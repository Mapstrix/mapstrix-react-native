package com.mapstrix.reactnative.navigation

import com.mapstrix.geojson.Point
import com.mapstrix.navigation.core.CarRoute
import com.mapstrix.navigation.core.CarRoutes
import com.mapstrix.navigation.ui.NavigationWaypoint
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class WaypointRecord : Record {
    @Field val latitude: Double = 0.0
    @Field val longitude: Double = 0.0
    @Field val name: String? = null
    @Field val separatesLegs: Boolean = true
}

class CarRouteRecord : Record {
    @Field val id: String = ""
    @Field val title: String = ""
    @Field val subtitle: String? = null
    @Field val destination: WaypointRecord = WaypointRecord()
    @Field val waypoints: List<WaypointRecord> = emptyList()

    fun toCarRoute() = CarRoute(id, title, destination.toWaypoint(), subtitle, waypoints.map { it.toWaypoint() })
}

private fun WaypointRecord.toWaypoint() = NavigationWaypoint(Point.fromLngLat(longitude, latitude), name, separatesLegs)

class MapstrixNavigationModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("MapstrixNavigation")

        AsyncFunction("setCarRoutes") { routes: List<CarRouteRecord> ->
            val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
            CarRoutes.set(context, routes.map { it.toCarRoute() })
        }.runOnQueue(Queues.MAIN)

        View(MapstrixNavigationView::class) {
            Events("onLocationChange", "onRouteProgressChange", "onRoadClosure", "onSpeedLimitChange", "onError", "onCancelNavigation", "onArrive")

            // [longitude, latitude], as the pawan-pk native component takes it.
            Prop("startOrigin") { view: MapstrixNavigationView, value: List<Double>? -> view.startOrigin = value }
            Prop("destination") { view: MapstrixNavigationView, value: List<Double>? -> view.destination = value }
            Prop("destinationTitle") { view: MapstrixNavigationView, value: String? -> view.destinationTitle = value }
            Prop("waypoints") { view: MapstrixNavigationView, value: List<WaypointRecord>? -> view.waypoints = value ?: emptyList() }
            Prop("separateLegs") { view: MapstrixNavigationView, value: Boolean? -> view.separateLegs = value }
            Prop("language") { view: MapstrixNavigationView, value: String? -> view.language = value }
            Prop("distanceUnit") { view: MapstrixNavigationView, value: String? -> view.distanceUnit = value }
            Prop("mute") { view: MapstrixNavigationView, value: Boolean? -> view.mute = value ?: false }
            Prop("showCancelButton") { view: MapstrixNavigationView, value: Boolean? -> view.showCancelButton = value ?: false }
            Prop("showDetourButton") { view: MapstrixNavigationView, value: Boolean? -> view.showDetourButton = value ?: false }
            Prop("showSpeedLimit") { view: MapstrixNavigationView, value: Boolean? -> view.showSpeedLimit = value ?: false }
            Prop("shouldSimulateRoute") { view: MapstrixNavigationView, value: Boolean? -> view.simulate = value ?: false }
            Prop("travelMode") { view: MapstrixNavigationView, value: String? -> view.travelMode = value }
            Prop("accessToken") { view: MapstrixNavigationView, value: String? -> view.accessToken = value }
            Prop("baseUrl") { view: MapstrixNavigationView, value: String? -> view.baseUrl = value }

            OnViewDidUpdateProps { view: MapstrixNavigationView -> view.applyProps() }
            OnViewDestroys { view: MapstrixNavigationView -> view.navigationView.destroy() }
        }
    }
}
