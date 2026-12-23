import CoreLocation
import ExpoModulesCore

struct WaypointRecord: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var name: String?
  @Field var separatesLegs: Bool = true
}

struct CarRouteRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var subtitle: String?
  @Field var destination: WaypointRecord = WaypointRecord()
  @Field var waypoints: [WaypointRecord] = []

  var carRoute: CarRoute { CarRoute(id: id, title: title, subtitle: subtitle, destination: destination.stop, waypoints: waypoints.map(\.stop)) }
}

extension WaypointRecord {
  var stop: CarRoute.Stop {
    CarRoute.Stop(coordinate: CLLocationCoordinate2D(latitude: latitude, longitude: longitude), name: name, separatesLegs: separatesLegs)
  }
}

public class MapstrixNavigationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MapstrixNavigation")

    AsyncFunction("setCarRoutes") { (routes: [CarRouteRecord]) in CarRoutes.all = routes.map(\.carRoute) }.runOnQueue(.main)

    View(MapstrixNavigationView.self) {
      Events("onLocationChange", "onRouteProgressChange", "onRoadClosure", "onSpeedLimitChange", "onError", "onCancelNavigation", "onArrive")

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
      Prop("showDetourButton") { (view: MapstrixNavigationView, value: Bool?) in view.showDetourButton = value ?? false }
      Prop("showSpeedLimit") { (view: MapstrixNavigationView, value: Bool?) in view.showSpeedLimit = value ?? false }
      Prop("shouldSimulateRoute") { (view: MapstrixNavigationView, value: Bool?) in view.simulate = value ?? false }
      Prop("travelMode") { (view: MapstrixNavigationView, value: String?) in view.travelMode = value }
      Prop("accessToken") { (view: MapstrixNavigationView, value: String?) in view.accessToken = value }
      Prop("baseUrl") { (view: MapstrixNavigationView, value: String?) in view.baseUrl = value }

      OnViewDidUpdateProps { (view: MapstrixNavigationView) in view.applyProps() }
    }
  }
}
