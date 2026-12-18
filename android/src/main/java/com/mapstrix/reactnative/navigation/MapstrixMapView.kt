package com.mapstrix.reactnative.navigation

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PointF
import android.graphics.RectF
import com.mapstrix.common.Mapstrix
import com.mapstrix.common.MapstrixOptions
import com.mapstrix.geojson.Point
import com.mapstrix.maps.CameraOptions
import com.mapstrix.maps.MapInitOptions
import com.mapstrix.maps.MapView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdate
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.location.modes.CameraMode
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.Layer
import org.maplibre.android.style.layers.LayoutPropertyValue
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PaintPropertyValue
import org.maplibre.android.style.layers.PropertyValue
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource

/**
 * Hosts the SDK's MapView. Sources and layers come from the JS components as JSON and are applied to the
 * MapLibre style, and again after every style load.
 */
class MapstrixMapView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    override val shouldUseAndroidLayout = true

    private val onPress by EventDispatcher()
    private val onLongPress by EventDispatcher()
    private val onCameraChanged by EventDispatcher()
    private val onMapIdle by EventDispatcher()
    private val onDidFinishLoadingMap by EventDispatcher()
    private val onDidFailLoadingMap by EventDispatcher()
    private val onSourcePress by EventDispatcher()

    var styleURL: String? = null
    var sourcesJSON = "[]"
    var cameraJSON = ""
    var userLocationJSON = ""
    var compassEnabled = false
    var attributionEnabled = true
    var scrollEnabled = true
    var zoomEnabled = true
    var rotateEnabled = true
    var pitchEnabled = true

    val mapView = MapView(
        context,
        MapInitOptions(
            context,
            cameraOptions = CameraOptions.Builder().center(Point.fromLngLat(-3.2, 54.4)).zoom(4.6).build(),
            styleUri = null,
            textureView = true,
        ),
    )
    private var map: MapLibreMap? = null
    private var style: org.maplibre.android.maps.Style? = null
    private var appliedStyleURL: String? = null
    private var sources: List<JSONObject> = emptyList()
    private val appliedShapes = HashMap<String, String>()
    private val appliedLayers = HashMap<String, List<Pair<String, String>>>()
    private var appliedCameraRevision = -1
    private var appliedDefaultCamera = false
    private var appliedCameraJSON: String? = null
    private var appliedLocationKey: String? = null
    private val pendingCamera = ArrayList<(MapLibreMap) -> Unit>()
    private var gestureActive = false
    private val density = context.resources.displayMetrics.density

    init {
        addView(mapView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        mapView.mapstrixMap.getMapLibreMap { m ->
            map = m
            m.addOnMapClickListener { latLng -> handleTap(m, latLng); true }
            m.addOnMapLongClickListener { latLng ->
                val p = m.projection.toScreenLocation(latLng)
                onLongPress(pressPayload(latLng, p))
                true
            }
            m.addOnCameraMoveStartedListener { reason -> gestureActive = reason == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE }
            m.addOnCameraMoveListener { onCameraChanged(cameraState()) }
            m.addOnCameraIdleListener {
                onMapIdle(cameraState())
                gestureActive = false
            }
            applyProps()
        }
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        post { flushCamera() }
    }

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        super.onWindowFocusChanged(hasWindowFocus)
        // The location permission may just have been granted: show the puck and follow if asked to.
        if (hasWindowFocus && style != null) applyUserLocation()
    }

    // Props

    fun applyProps() {
        val m = map ?: return
        m.uiSettings.isCompassEnabled = compassEnabled
        m.uiSettings.isAttributionEnabled = attributionEnabled
        m.uiSettings.isScrollGesturesEnabled = scrollEnabled
        m.uiSettings.isZoomGesturesEnabled = zoomEnabled
        m.uiSettings.isRotateGesturesEnabled = rotateEnabled
        m.uiSettings.isTiltGesturesEnabled = pitchEnabled

        val url = styleURL
        if (url != null && url != appliedStyleURL) {
            appliedStyleURL = url
            if (needsToken(url) && !ensureToken()) {
                onDidFailLoadingMap(mapOf("message" to "Mapstrix access token missing: set it in the config plugin or call Mapstrix.setAccessToken."))
            } else {
                style = null
                mapView.mapstrixMap.loadStyle(url) { loaded ->
                    style = loaded.maplibreStyle
                    appliedShapes.clear()
                    appliedLayers.clear()
                    syncSources(loaded.maplibreStyle)
                    appliedLocationKey = null
                    applyUserLocation()
                    onDidFinishLoadingMap(emptyMap<String, Any>())
                }
            }
        }

        sources = parseArray(sourcesJSON)
        style?.let { syncSources(it) }
        applyUserLocation()
        applyCameraProp()
    }

    private fun needsToken(url: String) = url.startsWith("mapstrix://") || url.startsWith("mapbox://")

    /** The token from Mapstrix.setAccessToken, else the config plugin's string resource. */
    private fun ensureToken(): Boolean {
        if (!MapstrixOptions.accessToken.isNullOrBlank()) return true
        val token = resourceString("mapstrix_access_token") ?: return false
        Mapstrix.configure(token, resourceString("mapstrix_base_url") ?: MapstrixOptions.DEFAULT_BASE_URL)
        return true
    }

    private fun resourceString(name: String): String? {
        val id = context.resources.getIdentifier(name, "string", context.packageName)
        return if (id == 0) null else context.getString(id).takeIf { it.isNotBlank() }
    }

    // Sources and layers

    private fun syncSources(s: org.maplibre.android.maps.Style) {
        val wanted = sources.map { it.optString("id") }.toSet()
        for (id in appliedLayers.keys.toList()) {
            if (id in wanted) continue
            appliedLayers[id]?.forEach { s.removeLayer(it.first) }
            s.removeSource(id)
            appliedLayers.remove(id)
            appliedShapes.remove(id)
        }

        for (spec in sources) {
            val id = spec.optString("id")
            if (id.isEmpty()) continue
            val shape = spec.optJSONObject("shape")?.toString() ?: """{"type":"FeatureCollection","features":[]}"""
            val existing = s.getSourceAs<GeoJsonSource>(id)
            if (existing == null) {
                s.addSource(GeoJsonSource(id, shape))
            } else if (appliedShapes[id] != shape) {
                existing.setGeoJson(shape)
            }
            appliedShapes[id] = shape

            val layerSpecs = spec.optJSONArray("layers")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
            val newIds = layerSpecs.map { it.optString("id") }
            val old = appliedLayers[id] ?: emptyList()
            old.filter { it.first !in newIds }.forEach { s.removeLayer(it.first) }
            val applied = ArrayList<Pair<String, String>>()
            for (ls in layerSpecs) {
                val lid = ls.optString("id")
                val specJSON = ls.toString()
                if (old.any { it.first == lid && it.second == specJSON } && s.getLayer(lid) != null) {
                    applied += lid to specJSON
                    continue
                }
                s.removeLayer(lid)
                makeLayer(ls, id)?.let { layer ->
                    val below = ls.optString("belowLayerID")
                    val above = ls.optString("aboveLayerID")
                    when {
                        below.isNotEmpty() && s.getLayer(below) != null -> s.addLayerBelow(layer, below)
                        above.isNotEmpty() && s.getLayer(above) != null -> s.addLayerAbove(layer, above)
                        else -> s.addLayer(layer)
                    }
                }
                applied += lid to specJSON
            }
            appliedLayers[id] = applied
        }
    }

    private fun makeLayer(spec: JSONObject, sourceId: String): Layer? {
        val id = spec.optString("id")
        val filter = spec.optJSONArray("filter")?.let { Expression.raw(it.toString()) }
        val layer: Layer = when (spec.optString("type")) {
            "line" -> LineLayer(id, sourceId).also { l -> filter?.let(l::setFilter) }
            "circle" -> CircleLayer(id, sourceId).also { l -> filter?.let(l::setFilter) }
            "fill" -> FillLayer(id, sourceId).also { l -> filter?.let(l::setFilter) }
            "symbol" -> SymbolLayer(id, sourceId).also { l -> filter?.let(l::setFilter) }
            else -> return null
        }
        val style = spec.optJSONObject("style")
        if (style != null) {
            val props = style.keys().asSequence().mapNotNull { key -> StyleValues.property(key, style.get(key)) }.toList()
            layer.setProperties(*props.toTypedArray())
        }
        if (spec.has("minZoomLevel")) layer.minZoom = spec.getDouble("minZoomLevel").toFloat()
        if (spec.has("maxZoomLevel")) layer.maxZoom = spec.getDouble("maxZoomLevel").toFloat()
        return layer
    }

    // User location

    @SuppressLint("MissingPermission")
    private fun applyUserLocation() {
        val m = map ?: return
        // Resetting the location component stops a running camera animation, so skip it when nothing changed, e.g. when
        // a new pin arrives in the middle of a flyTo. While it can't be enabled (no permission yet), keep trying.
        val spec = parseObject(userLocationJSON)
        val camera = parseObject(cameraJSON)
        val follow = camera?.optBoolean("followUserLocation") == true
        val visible = spec?.optBoolean("visible") == true
        val key = "$userLocationJSON|$cameraJSON"
        val running = m.locationComponent.let { it.isLocationComponentActivated && it.isLocationComponentEnabled }
        if (key == appliedLocationKey && (running || !(visible || follow))) return
        appliedLocationKey = key
        mapView.location.updateSettings {
            enabled = visible || follow
            puckBearingEnabled = spec?.optBoolean("showsUserHeadingIndicator") == true
        }
        // After the plugin's own update, which resets the camera mode.
        mapView.mapstrixMap.getStyle { _ ->
            mapView.mapstrixMap.getMapLibreMap { m ->
                val component = m.locationComponent
                if (!component.isLocationComponentActivated) return@getMapLibreMap
                try {
                    component.cameraMode = when {
                        !follow -> CameraMode.NONE
                        camera?.has("followHeading") == true -> CameraMode.TRACKING_GPS
                        else -> CameraMode.TRACKING
                    }
                    if (follow && camera?.has("followZoomLevel") == true) component.zoomWhileTracking(camera.getDouble("followZoomLevel"))
                } catch (_: Exception) {
                    // Location component not enabled (no permission yet).
                }
            }
        }
    }

    // Camera

    private fun applyCameraProp() {
        val m = map ?: return
        // Setting the limits again would also stop a running animation.
        if (cameraJSON == appliedCameraJSON) return
        appliedCameraJSON = cameraJSON
        val spec = parseObject(cameraJSON) ?: return
        if (spec.has("minZoomLevel")) m.setMinZoomPreference(spec.getDouble("minZoomLevel"))
        if (spec.has("maxZoomLevel")) m.setMaxZoomPreference(spec.getDouble("maxZoomLevel"))
        spec.optJSONObject("maxBounds")?.let { mb ->
            val ne = latLng(mb.optJSONArray("ne"))
            val sw = latLng(mb.optJSONArray("sw"))
            if (ne != null && sw != null) m.setLatLngBoundsForCameraTarget(LatLngBounds.from(ne.latitude, ne.longitude, sw.latitude, sw.longitude))
        }
        val first = !appliedDefaultCamera
        if (first) spec.optJSONObject("defaultSettings")?.let { d -> enqueueCamera { applyStop(it, d, immediate = true) } }
        appliedDefaultCamera = true
        val revision = spec.optInt("revision", 0)
        if (revision != appliedCameraRevision) {
            // The first camera of a new map jumps: animating from the default view looks like a glitch.
            spec.optJSONObject("stop")?.let { stop -> enqueueCamera { applyStop(it, stop, immediate = first) } }
        }
        appliedCameraRevision = revision
    }

    fun runCamera(json: String) {
        val stop = parseObject(json) ?: return
        post { enqueueCamera { applyStop(it, stop, immediate = false) } }
    }

    private fun enqueueCamera(block: (MapLibreMap) -> Unit) {
        pendingCamera += block
        flushCamera()
    }

    private fun flushCamera() {
        val m = map ?: return
        if (width == 0 || height == 0 || pendingCamera.isEmpty()) return
        val blocks = pendingCamera.toList()
        pendingCamera.clear()
        blocks.forEach { it(m) }
    }

    private fun applyStop(m: MapLibreMap, s: JSONObject, immediate: Boolean) {
        val mode = s.optString("animationMode", "easeTo")
        val ms = if (s.has("animationDuration")) s.getDouble("animationDuration") else if (mode == "flyTo") 2000.0 else 1000.0
        val duration = if (immediate || mode == "moveTo" || mode == "none") 0 else ms.toInt()
        val padding = s.optJSONObject("padding")
        val bounds = s.optJSONObject("bounds")
        val update: CameraUpdate = if (bounds != null) {
            val ne = latLng(bounds.optJSONArray("ne"))
            val sw = latLng(bounds.optJSONArray("sw"))
            if (ne == null || sw == null) return
            val b = LatLngBounds.from(maxOf(ne.latitude, sw.latitude), maxOf(ne.longitude, sw.longitude), minOf(ne.latitude, sw.latitude), minOf(ne.longitude, sw.longitude))
            fun px(k: String) = (((bounds.optDouble(k, 0.0)) + (padding?.optDouble(k, 0.0) ?: 0.0)) * density).toInt()
            CameraUpdateFactory.newLatLngBounds(
                b,
                if (s.has("heading")) s.getDouble("heading") else m.cameraPosition.bearing,
                if (s.has("pitch")) s.getDouble("pitch") else m.cameraPosition.tilt,
                px("paddingLeft"), px("paddingTop"), px("paddingRight"), px("paddingBottom"),
            )
        } else {
            val b = CameraPosition.Builder(m.cameraPosition)
            latLng(s.optJSONArray("centerCoordinate"))?.let(b::target)
            if (s.has("zoomLevel")) b.zoom(s.getDouble("zoomLevel"))
            if (s.has("heading")) b.bearing(s.getDouble("heading"))
            if (s.has("pitch")) b.tilt(s.getDouble("pitch"))
            if (padding != null) {
                fun px(k: String) = padding.optDouble(k, 0.0) * density
                b.padding(px("paddingLeft"), px("paddingTop"), px("paddingRight"), px("paddingBottom"))
            }
            CameraUpdateFactory.newCameraPosition(b.build())
        }
        when {
            duration <= 0 -> m.moveCamera(update)
            mode == "flyTo" -> m.animateCamera(update, duration)
            else -> m.easeCamera(update, duration)
        }
    }

    fun cameraState(): Map<String, Any> {
        val m = map ?: return emptyMap()
        val c = m.cameraPosition
        val b = m.projection.visibleRegion.latLngBounds
        return mapOf(
            "center" to listOf(c.target?.longitude ?: 0.0, c.target?.latitude ?: 0.0),
            "zoom" to c.zoom,
            "heading" to c.bearing,
            "pitch" to c.tilt,
            "bounds" to mapOf(
                "ne" to listOf(b.longitudeEast, b.latitudeNorth),
                "sw" to listOf(b.longitudeWest, b.latitudeSouth),
            ),
            "isGestureActive" to gestureActive,
        )
    }

    // Taps

    private fun handleTap(m: MapLibreMap, latLng: LatLng) {
        val p = m.projection.toScreenLocation(latLng)
        for (spec in sources.reversed()) {
            if (!spec.optBoolean("pressable")) continue
            val id = spec.optString("id")
            val layerIds = appliedLayers[id]?.map { it.first }?.filter { style?.getLayer(it) != null } ?: continue
            if (layerIds.isEmpty()) continue
            val h = (spec.optDouble("hitbox", 12.0) * density).toFloat()
            val features = m.queryRenderedFeatures(RectF(p.x - h, p.y - h, p.x + h, p.y + h), *layerIds.toTypedArray())
            if (features.isNotEmpty()) {
                val json = JSONArray(features.map { JSONObject(it.toJson()) }).toString()
                onSourcePress(pressPayload(latLng, p) + mapOf("sourceId" to id, "features" to json))
                return
            }
        }
        onPress(pressPayload(latLng, p))
    }

    private fun pressPayload(latLng: LatLng, p: PointF): Map<String, Any> = mapOf(
        "longitude" to latLng.longitude,
        "latitude" to latLng.latitude,
        "x" to p.x / density,
        "y" to p.y / density,
    )

    // Helpers

    private fun parseObject(text: String): JSONObject? = if (text.isBlank()) null else runCatching { JSONObject(text) }.getOrNull()
    private fun parseArray(text: String): List<JSONObject> =
        runCatching { JSONArray(text).let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }.getOrDefault(emptyList())

    private fun latLng(a: JSONArray?): LatLng? = if (a == null || a.length() < 2) null else LatLng(a.getDouble(1), a.getDouble(0))
}

/** Turns @rnmapbox/maps-style layer style props into MapLibre Android property values. */
internal object StyleValues {
    /** Properties that live in a layer's layout rather than its paint. */
    private val LAYOUT = setOf(
        "line-cap", "line-join", "line-sort-key", "circle-sort-key", "fill-sort-key", "visibility",
        "symbol-placement", "symbol-sort-key", "text-field", "text-font", "text-size", "text-anchor", "text-offset",
        "text-max-width", "text-allow-overlap", "text-ignore-placement", "text-optional", "text-transform",
        "text-letter-spacing", "text-justify",
    )

    fun property(key: String, value: Any): PropertyValue<*>? {
        val name = key.replace(Regex("([A-Z])")) { "-" + it.value.lowercase() }
        val converted: Any = when (value) {
            is JSONArray -> {
                val items = (0 until value.length()).map { value.get(it) }
                when {
                    name == "text-font" -> items.map { it.toString() }.toTypedArray()
                    items.firstOrNull() is String -> Expression.raw(value.toString())
                    else -> items.map { (it as Number).toFloat() }.toTypedArray()
                }
            }
            is Number -> value.toFloat()
            is Boolean, is String -> value
            else -> return null
        }
        return if (name in LAYOUT) LayoutPropertyValue(name, converted) else PaintPropertyValue(name, converted)
    }
}
