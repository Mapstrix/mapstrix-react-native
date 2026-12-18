package com.mapstrix.reactnative.navigation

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

class MapstrixNavigationModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("MapstrixNavigation")

        View(MapstrixNavigationView::class) {
            Events("onLocationChange", "onRouteProgressChange", "onError", "onCancelNavigation", "onArrive")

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
            Prop("shouldSimulateRoute") { view: MapstrixNavigationView, value: Boolean? -> view.simulate = value ?: false }
            Prop("travelMode") { view: MapstrixNavigationView, value: String? -> view.travelMode = value }
            Prop("accessToken") { view: MapstrixNavigationView, value: String? -> view.accessToken = value }
            Prop("baseUrl") { view: MapstrixNavigationView, value: String? -> view.baseUrl = value }

            OnViewDidUpdateProps { view: MapstrixNavigationView -> view.applyProps() }
            OnViewDestroys { view: MapstrixNavigationView -> view.navigationView.destroy() }
        }
    }
}
