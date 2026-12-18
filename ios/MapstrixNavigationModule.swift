import ExpoModulesCore

struct WaypointRecord: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var name: String?
  @Field var separatesLegs: Bool = true
}

public class MapstrixNavigationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MapstrixNavigation")

    View(MapstrixNavigationView.self) {
      Events("onLocationChange", "onRouteProgressChange", "onError", "onCancelNavigation", "onArrive")

      // [longitude, latitude], as the pawan-pk native component takes it.
      Prop("startOrigin") { (view: MapstrixNavigationView, value: [Double]?) in view.startOrigin = value }
      Prop("destination") { (view: MapstrixNavigationView, value: [Double]?) in view.destination = value }
      Prop("destinationTitle") { (view: MapstrixNavigationView, value: String?) in view.destinationTitle = value }
      Prop("waypoints") { (view: MapstrixNavigationView, value: [WaypointRecord]?) in view.waypoints = value ?? [] }
      Prop("separateLegs") { (view: MapstrixNavigationView, value: Bool?) in view.separateLegs = value }
      Prop("language") { (view: MapstrixNavigationView, value: String?) in view.language = value }
      Prop("distanceUnit") { (view: MapstrixNavigationView, value: String?) in view.distanceUnit = value }
      Prop("mute") { (view: MapstrixNavigationView, value: Bool?) in view.mute = value ?? false }
      Prop("showCancelButton") { (view: MapstrixNavigationView, value: Bool?) in view.showCancelButton = value ?? false }
      Prop("shouldSimulateRoute") { (view: MapstrixNavigationView, value: Bool?) in view.simulate = value ?? false }
      Prop("travelMode") { (view: MapstrixNavigationView, value: String?) in view.travelMode = value }
      Prop("accessToken") { (view: MapstrixNavigationView, value: String?) in view.accessToken = value }
      Prop("baseUrl") { (view: MapstrixNavigationView, value: String?) in view.baseUrl = value }

      OnViewDidUpdateProps { (view: MapstrixNavigationView) in view.applyProps() }
    }
  }
}
