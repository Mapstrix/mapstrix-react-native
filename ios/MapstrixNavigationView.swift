import ExpoModulesCore
import UIKit

/// Hosts the SDK's NavigationViewController inside a React Native view.
class MapstrixNavigationView: ExpoView, NavigationViewControllerDelegate {
  let onLocationChange = EventDispatcher()
  let onRouteProgressChange = EventDispatcher()
  let onRoadClosure = EventDispatcher()
  let onSpeedLimitChange = EventDispatcher()
  let onError = EventDispatcher()
  let onCancelNavigation = EventDispatcher()
  let onArrive = EventDispatcher()

  var startOrigin: [Double]?
  var destination: [Double]?
  var destinationTitle: String?
  var waypoints: [WaypointRecord] = []
  var separateLegs: Bool?
  var language: String?
  var distanceUnit: String?
  var mute = false
  var showCancelButton = false
  var showDetourButton = false
  var showSpeedLimit = false
  var simulate = false
  var travelMode: String?
  var accessToken: String?
  var baseUrl: String?

  private var startedWith: String?
  private var appliedMute: Bool?
  private var speedLimit: Measurement<UnitSpeed>?
  private var request: URLSessionDataTask?
  private var navigationViewController: NavigationViewController?
  private var routeOptions: RouteOptions?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
  }

  /// Called once per batch of prop changes. Starts navigation when the route props are complete or change.
  func applyProps() {
    NavigationSettings.shared.distanceUnit = distanceUnit == "metric" ? .metric : .imperial
    // Only when the prop changes: the driver may have muted with a button, here or in the car.
    if mute != appliedMute {
      appliedMute = mute
      navigationViewController?.isMuted = mute
      if navigationViewController == nil { NavigationSettings.shared.voiceMuted = mute }
    }
    navigationViewController?.showsCancelButton = showCancelButton
    navigationViewController?.showsDetourButton = showDetourButton
    navigationViewController?.showsSpeedLimits = showSpeedLimit

    guard let origin = startOrigin, origin.count >= 2, let dest = destination, dest.count >= 2 else { return }
    let key = "\(origin)|\(dest)|\(destinationTitle ?? "")|\(waypoints.map { "\($0.latitude),\($0.longitude),\($0.name ?? ""),\($0.separatesLegs)" })|\(String(describing: separateLegs))|\(simulate)|\(language ?? "")|\(travelMode ?? "")"
    guard key != startedWith else { return }

    if let token = accessToken, !token.isEmpty {
      Mapstrix.configure(accessToken: token, baseURL: baseUrl.flatMap(URL.init(string:)) ?? Mapstrix.baseURL)
    }
    guard Mapstrix.accessToken != nil else {
      onError(["message": "Mapstrix access token missing: set it in the config plugin or the accessToken prop."])
      return
    }
    startedWith = key
    stopNavigation()

    var all = [Waypoint(coordinate: CLLocationCoordinate2D(latitude: origin[1], longitude: origin[0]))]
    for w in waypoints {
      let wp = Waypoint(coordinate: CLLocationCoordinate2D(latitude: w.latitude, longitude: w.longitude), name: w.name)
      wp.separatesLegs = separateLegs ?? w.separatesLegs
      all.append(wp)
    }
    all.append(Waypoint(coordinate: CLLocationCoordinate2D(latitude: dest[1], longitude: dest[0]), name: destinationTitle))
    let mode = ["driving", "driving-traffic", "walking", "cycling"].contains(travelMode ?? "") ? travelMode! : "driving-traffic"
    let options = NavigationRouteOptions(waypoints: all, profileIdentifier: ProfileIdentifier(rawValue: "mapbox/\(mode)"))
    if let language, !language.isEmpty { options.locale = Locale(identifier: language) }
    options.distanceMeasurementSystem = distanceUnit == "metric" ? .metric : .imperial
    options.includesAlternativeRoutes = false
    routeOptions = options

    request = Directions.shared.calculate(options) { [weak self] _, result in
      guard let self, self.routeOptions === options else { return }
      switch result {
      case .failure(let error):
        self.onError(["message": error.localizedDescription])
      case .success(let response):
        self.startGuidance(response: response, options: options)
      }
    }
  }

  private func startGuidance(response: RouteResponse, options: RouteOptions) {
    let vc = NavigationViewController(for: response, routeIndex: 0, routeOptions: options,
                                      navigationOptions: NavigationOptions(simulationMode: simulate ? .always : .never))
    vc.delegate = self
    vc.showsCancelButton = showCancelButton
    vc.showsDetourButton = showDetourButton
    vc.showsSpeedLimits = showSpeedLimit
    vc.isMuted = mute
    navigationViewController = vc
    attach(vc)
  }

  private func attach(_ vc: NavigationViewController) {
    guard let parent = parentViewController else { return }
    parent.addChild(vc)
    vc.view.frame = bounds
    vc.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(vc.view)
    vc.didMove(toParent: parent)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil, let vc = navigationViewController, vc.parent == nil { attach(vc) }
    if window == nil { stopNavigation() }
  }

  private func stopNavigation() {
    request?.cancel()
    guard let vc = navigationViewController else { return }
    vc.navigationService.stop()
    vc.willMove(toParent: nil)
    vc.view.removeFromSuperview()
    vc.removeFromParent()
    navigationViewController = nil
  }

  private var parentViewController: UIViewController? {
    var r: UIResponder? = self
    while let next = r?.next {
      if let vc = next as? UIViewController { return vc }
      r = next
    }
    return nil
  }

  // MARK: NavigationViewControllerDelegate

  func navigationViewController(_ vc: NavigationViewController, didUpdate progress: RouteProgress, with location: CLLocation, rawLocation: CLLocation) {
    onLocationChange([
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
      "heading": location.course >= 0 ? location.course : 0,
      "accuracy": location.horizontalAccuracy,
    ])
    onRouteProgressChange([
      "distanceTraveled": progress.distanceTraveled,
      "durationRemaining": progress.durationRemaining,
      "fractionTraveled": progress.fractionTraveled,
      "distanceRemaining": progress.distanceRemaining,
    ])
    let limit = progress.currentLegProgress.currentSpeedLimit.flatMap { $0.value.isFinite ? $0 : nil }
    if limit != speedLimit {
      let unit = (limit ?? speedLimit)?.unit == .kilometersPerHour ? "km/h" : "mph"
      speedLimit = limit
      onSpeedLimitChange(["speed": limit.map { Int($0.value.rounded()) } as Any? ?? NSNull(), "unit": unit])
    }
  }

  func navigationViewController(_ vc: NavigationViewController, didApproach roadClosure: UpcomingRoadClosure) {
    onRoadClosure([
      "description": roadClosure.incident.description,
      "roads": roadClosure.incident.affectedRoadNames ?? [],
      "distance": roadClosure.distance,
    ])
  }

  func navigationViewController(_ vc: NavigationViewController, didArriveAt waypoint: Waypoint) -> Bool {
    // Index of the stop: 1 for the first stop after the origin (the leg it ends, plus one).
    let index = (vc.route.legs.firstIndex { $0.destination === waypoint }
      ?? routeOptions?.legSeparators.dropFirst().firstIndex { $0 === waypoint }.map { $0 - 1 }
      ?? vc.navigationService.routeProgress.legIndex) + 1
    onArrive([
      "latitude": waypoint.coordinate.latitude,
      "longitude": waypoint.coordinate.longitude,
      "name": waypoint.name ?? String(index),
      "index": index,
    ])
    return true
  }

  func navigationViewControllerDidDismiss(_ vc: NavigationViewController, byCanceling canceled: Bool) {
    // Embedded, so nothing to dismiss: the JS side decides what to show next.
    if canceled { onCancelNavigation(["message": "Navigation cancelled"]) }
  }

  func navigationViewController(_ vc: NavigationViewController, didFailToRerouteWith error: Error) {
    onError(["message": error.localizedDescription])
  }
}
