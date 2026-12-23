package com.mapstrix.reactnative.navigation

import android.content.Context
import com.mapstrix.common.Mapstrix
import com.mapstrix.common.MapstrixOptions
import com.mapstrix.common.location.Location
import com.mapstrix.geojson.Point
import com.mapstrix.navigation.base.trip.model.RouteProgress
import com.mapstrix.navigation.base.trip.model.UpcomingRoadClosure
import com.mapstrix.navigation.ui.NavigationView
import com.mapstrix.navigation.ui.NavigationViewListener
import com.mapstrix.navigation.ui.NavigationWaypoint
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class MapstrixNavigationView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    // NavigationView lays out its own children, which React Native's layout does not do for native views.
    override val shouldUseAndroidLayout = true

    private val onLocationChange by EventDispatcher()
    private val onRouteProgressChange by EventDispatcher()
    private val onRoadClosure by EventDispatcher()
    private val onSpeedLimitChange by EventDispatcher<Map<String, Any?>>()
    private val onError by EventDispatcher()
    private val onCancelNavigation by EventDispatcher()
    private val onArrive by EventDispatcher()

    var startOrigin: List<Double>? = null
    var destination: List<Double>? = null
    var destinationTitle: String? = null
    var waypoints: List<WaypointRecord> = emptyList()
    var separateLegs: Boolean? = null
    var language: String? = null
    var distanceUnit: String? = null
    var mute = false
    var showCancelButton = false
    var showDetourButton = false
    var showSpeedLimit = false
    var simulate = false
    var travelMode: String? = null
    var accessToken: String? = null
    var baseUrl: String? = null

    val navigationView = NavigationView(context)
    private var startedWith: List<Any?>? = null
    private var appliedMute: Boolean? = null
    private var speedLimit: Pair<Int, String?>? = null

    init {
        addView(navigationView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        navigationView.listener = object : NavigationViewListener {
            override fun onLocationChange(location: Location) = onLocationChange(
                mapOf(
                    "latitude" to location.latitude,
                    "longitude" to location.longitude,
                    "heading" to (location.bearing ?: 0.0),
                    "accuracy" to (location.horizontalAccuracy ?: 0.0),
                ),
            )

            override fun onRouteProgressChange(progress: RouteProgress) {
                onRouteProgressChange(
                    mapOf(
                        "distanceTraveled" to progress.distanceTraveled,
                        "durationRemaining" to progress.durationRemaining,
                        "fractionTraveled" to progress.fractionTraveled,
                        "distanceRemaining" to progress.distanceRemaining,
                    ),
                )
                val limit = progress.currentLegProgress.currentSpeedLimit?.let { l -> l.speed()?.let { it to l.unit() } }
                if (limit != speedLimit) {
                    val unit = (limit ?: speedLimit)?.second ?: "mph"
                    speedLimit = limit
                    onSpeedLimitChange(mapOf("speed" to limit?.first, "unit" to unit))
                }
            }

            override fun onRoadClosureAhead(roadClosure: UpcomingRoadClosure) = onRoadClosure(
                mapOf(
                    "description" to roadClosure.incident.description().orEmpty(),
                    "roads" to roadClosure.incident.affectedRoadNames().orEmpty(),
                    "distance" to roadClosure.distance,
                ),
            )

            override fun onError(message: String) = onError(mapOf("message" to message))

            override fun onCancelNavigation() = onCancelNavigation(mapOf("message" to "Navigation cancelled"))

            override fun onArrive(waypointIndex: Int, point: Point, name: String?, isFinalDestination: Boolean) = onArrive(
                buildMap {
                    put("latitude", point.latitude())
                    put("longitude", point.longitude())
                    put("index", waypointIndex)
                    put("name", name ?: waypointIndex.toString())
                },
            )
        }
    }

    /** Called once per batch of prop changes. Starts navigation when the route props are complete or change. */
    fun applyProps() {
        // Only when the prop changes: the driver may have muted with a button, here or in the car.
        if (mute != appliedMute) {
            appliedMute = mute
            navigationView.isMuted = mute
        }
        navigationView.showCancelButton = showCancelButton
        navigationView.showDetourButton = showDetourButton
        navigationView.showSpeedLimit = showSpeedLimit
        distanceUnit?.let { navigationView.distanceUnit = it }
        language?.let { navigationView.language = it }
        navigationView.simulateRoute = simulate
        navigationView.profile = travelMode?.takeIf { it in TRAVEL_MODES } ?: "driving-traffic"

        val origin = startOrigin?.takeIf { it.size >= 2 } ?: return
        val dest = destination?.takeIf { it.size >= 2 } ?: return
        val key = listOf(origin, dest, destinationTitle, waypoints.map { listOf(it.latitude, it.longitude, it.name, it.separatesLegs) }, separateLegs, simulate, travelMode)
        if (key == startedWith) return

        // The props win, then Mapstrix.setAccessToken from JavaScript, then the config plugin.
        val configured = MapstrixOptions.accessToken?.takeIf { it.isNotBlank() }
        val token = accessToken ?: configured ?: resourceString("mapstrix_access_token")
        if (token.isNullOrBlank()) {
            onError(mapOf("message" to "Mapstrix access token missing: set it in the config plugin or the accessToken prop."))
            return
        }
        val url = baseUrl ?: if (configured != null) MapstrixOptions.baseUrl else resourceString("mapstrix_base_url")
        Mapstrix.configure(token, url ?: MapstrixOptions.DEFAULT_BASE_URL)

        if (startedWith != null) navigationView.stopNavigation()
        startedWith = key
        navigationView.startNavigation(
            Point.fromLngLat(origin[0], origin[1]),
            NavigationWaypoint(Point.fromLngLat(dest[0], dest[1]), destinationTitle),
            waypoints.map {
                NavigationWaypoint(Point.fromLngLat(it.longitude, it.latitude), it.name, separateLegs ?: it.separatesLegs)
            },
        )
    }

    private fun resourceString(name: String): String? {
        val id = context.resources.getIdentifier(name, "string", context.packageName)
        return if (id == 0) null else context.getString(id).takeIf { it.isNotBlank() }
    }

    private companion object {
        val TRAVEL_MODES = setOf("driving", "driving-traffic", "walking", "cycling")
    }
}
