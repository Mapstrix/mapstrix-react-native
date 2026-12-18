package com.mapstrix.reactnative.navigation

import com.mapstrix.common.Mapstrix
import com.mapstrix.common.MapstrixOptions
import com.mapstrix.geojson.Point
import com.mapstrix.maps.Cancelable
import com.mapstrix.maps.CoordinateBounds
import com.mapstrix.maps.OfflineManager
import com.mapstrix.maps.TileRegion
import com.mapstrix.maps.TileRegionError
import com.mapstrix.maps.TileRegionLoadOptions
import com.mapstrix.maps.TileStore
import com.mapstrix.maps.TilesetDescriptorOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class OfflinePackRecord : Record {
    @Field val styleURLs: List<String> = emptyList()
    @Field val west: Double = 0.0
    @Field val south: Double = 0.0
    @Field val east: Double = 0.0
    @Field val north: Double = 0.0
    @Field val minZoom: Int = 0
    @Field val maxZoom: Int = 15
}

/**
 * `MapView` for React Native, plus `Mapstrix.setAccessToken`. The JS components (Camera, ShapeSource, layers…)
 * are collected into the `camera`, `sources` and `userLocation` JSON props.
 */
class MapstrixMapsModule : Module() {
    private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    private val offlineLoads = HashMap<String, Cancelable>()

    private fun offlineStatus(r: TileRegion): Map<String, Any> = mapOf(
        "name" to r.id, "state" to if (r.isComplete) "complete" else "inactive",
        "completedResourceCount" to r.completedResourceCount.toDouble(), "requiredResourceCount" to r.requiredResourceCount.toDouble(),
        "completedResourceSize" to r.completedResourceSize.toDouble(), "precise" to true, "metadata" to (r.metadata ?: ""),
    )

    private fun <T> settle(promise: Promise, result: Result<T>, value: (T) -> Any? = { null }) =
        result.fold({ promise.resolve(value(it)) }, { promise.reject("ERR_MAPSTRIX_OFFLINE", it.message, it) })

    private fun offlineLoad(name: String, pack: OfflinePackRecord, metadata: String) {
        val manager = OfflineManager(context)
        val options = TileRegionLoadOptions.Builder()
            .bounds(CoordinateBounds(Point.fromLngLat(pack.west, pack.south), Point.fromLngLat(pack.east, pack.north)))
            .descriptors(pack.styleURLs.map {
                manager.createTilesetDescriptor(TilesetDescriptorOptions.Builder().styleURI(it).minZoom(pack.minZoom).maxZoom(pack.maxZoom).build())
            })
            .metadata(metadata)
            .build()
        offlineLoads[name] = TileStore.create(context).loadTileRegion(
            name, options,
            onProgress = { p ->
                sendEvent("onOfflineProgress", mapOf(
                    "name" to name, "state" to "active", "completedResourceCount" to p.completedResourceCount.toDouble(),
                    "requiredResourceCount" to p.requiredResourceCount.toDouble(), "completedResourceSize" to p.completedResourceSize.toDouble(),
                    "precise" to p.isRequiredResourceCountPrecise,
                ))
            },
            onError = { sendEvent("onOfflineError", mapOf("name" to name, "message" to it.message, "fatal" to false)) },
            onFinished = { result ->
                result.onSuccess { sendEvent("onOfflineProgress", offlineStatus(it)) }.onFailure {
                    if ((it as? TileRegionError)?.isCanceled != true) sendEvent("onOfflineError", mapOf("name" to name, "message" to it.message, "fatal" to true))
                }
            },
        )
    }

    override fun definition() = ModuleDefinition {
        Name("MapstrixMaps")

        Function("setAccessToken") { token: String, baseUrl: String? ->
            Mapstrix.configure(token, baseUrl ?: MapstrixOptions.baseUrl)
        }
        Function("getAccessToken") { MapstrixOptions.accessToken }

        // offlineManager (src/maps/offline.ts)
        Events("onOfflineProgress", "onOfflineError")

        AsyncFunction("offlineLoad") { name: String, pack: OfflinePackRecord, metadata: String -> offlineLoad(name, pack, metadata) }.runOnQueue(Queues.MAIN)
        AsyncFunction("offlinePause") { name: String ->
            offlineLoads.remove(name)?.cancel()
            Unit
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("offlineList") { promise: Promise ->
            TileStore.create(context).getAllTileRegions { settle(promise, it) { all -> all.map(::offlineStatus) } }
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("offlineRemove") { name: String, promise: Promise ->
            offlineLoads.remove(name)
            TileStore.create(context).removeTileRegion(name) { settle(promise, it) }
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("offlineInvalidate") { name: String, promise: Promise ->
            TileStore.create(context).invalidateTileRegion(name) { settle(promise, it) }
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("setMaximumAmbientCacheSize") { bytes: Double, promise: Promise ->
            OfflineManager(context).setMaximumAmbientCacheSize(bytes.toLong().coerceAtLeast(0)) { settle(promise, it) }
        }
        AsyncFunction("clearAmbientCache") { promise: Promise -> OfflineManager(context).clearAmbientCache { settle(promise, it) } }
        AsyncFunction("invalidateAmbientCache") { promise: Promise -> OfflineManager(context).invalidateAmbientCache { settle(promise, it) } }

        View(MapstrixMapView::class) {
            Events("onPress", "onLongPress", "onCameraChanged", "onMapIdle", "onDidFinishLoadingMap", "onDidFailLoadingMap", "onSourcePress")

            Prop("styleURL") { view: MapstrixMapView, value: String? -> view.styleURL = value }
            Prop("sources") { view: MapstrixMapView, value: String? -> view.sourcesJSON = value ?: "[]" }
            Prop("camera") { view: MapstrixMapView, value: String? -> view.cameraJSON = value ?: "" }
            Prop("userLocation") { view: MapstrixMapView, value: String? -> view.userLocationJSON = value ?: "" }
            Prop("compassEnabled") { view: MapstrixMapView, value: Boolean? -> view.compassEnabled = value ?: false }
            Prop("attributionEnabled") { view: MapstrixMapView, value: Boolean? -> view.attributionEnabled = value ?: true }
            Prop("scrollEnabled") { view: MapstrixMapView, value: Boolean? -> view.scrollEnabled = value ?: true }
            Prop("zoomEnabled") { view: MapstrixMapView, value: Boolean? -> view.zoomEnabled = value ?: true }
            Prop("rotateEnabled") { view: MapstrixMapView, value: Boolean? -> view.rotateEnabled = value ?: true }
            Prop("pitchEnabled") { view: MapstrixMapView, value: Boolean? -> view.pitchEnabled = value ?: true }

            OnViewDidUpdateProps { view: MapstrixMapView -> view.applyProps() }
            OnViewDestroys { view: MapstrixMapView -> view.mapView.onDestroy() }

            AsyncFunction("setCamera") { view: MapstrixMapView, json: String -> view.runCamera(json) }
            AsyncFunction("getCameraState") { view: MapstrixMapView -> view.cameraState() }
        }
    }
}
