import ExpoModulesCore
import MapLibre
import UIKit

/// Hosts the SDK's MapView. Sources and layers come from the JS components as JSON and are applied to the
/// MapLibre style, and again after every style load.
class MapstrixMapView: ExpoView, MLNMapViewDelegate, UIGestureRecognizerDelegate {
  let onPress = EventDispatcher()
  let onLongPress = EventDispatcher()
  let onCameraChanged = EventDispatcher()
  let onMapIdle = EventDispatcher()
  let onDidFinishLoadingMap = EventDispatcher()
  let onDidFailLoadingMap = EventDispatcher()
  let onSourcePress = EventDispatcher()

  var styleURL: String?
  var sourcesJSON = "[]"
  var cameraJSON = ""
  var userLocationJSON = ""
  var compassEnabled = false
  var attributionEnabled = true
  var scrollEnabled = true
  var zoomEnabled = true
  var rotateEnabled = true
  var pitchEnabled = true

  private let map: MapView
  private var mlView: MLNMapView { map.mapLibreView }
  private var appliedStyleURL: String?
  private var styleLoaded = false
  private var sources: [[String: Any]] = []
  /// Per source: its shape as JSON text (to skip unchanged updates) and its layers' ids and specs.
  private var appliedShapes: [String: String] = [:]
  private var appliedLayers: [String: [(id: String, spec: String)]] = [:]
  private var appliedCameraJSON: String?
  private var appliedCameraRevision = -1
  private var appliedDefaultCamera = false
  /// Camera work waits for a real size: fitting bounds needs it.
  private var pendingCamera: [() -> Void] = []
  private var gestureActive = false

  required init(appContext: AppContext? = nil) {
    map = MapView(frame: .zero, mapInitOptions: MapInitOptions(cameraOptions: CameraOptions(center: CLLocationCoordinate2D(latitude: 54.4, longitude: -3.2), zoom: 4.6), styleURI: nil))
    super.init(appContext: appContext)
    clipsToBounds = true
    map.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    map.frame = bounds
    addSubview(map)
    map.mapLibreDelegate = self

    let tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
    tap.delegate = self
    // Single taps wait for the map's double-tap zoom to fail.
    for r in mlView.gestureRecognizers ?? [] {
      if let t = r as? UITapGestureRecognizer, t.numberOfTapsRequired == 2 { tap.require(toFail: t) }
    }
    mlView.addGestureRecognizer(tap)
    let longPress = UILongPressGestureRecognizer(target: self, action: #selector(handleLongPress(_:)))
    longPress.delegate = self
    mlView.addGestureRecognizer(longPress)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    flushCamera()
  }

  func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

  // MARK: Props

  func applyProps() {
    mlView.compassView.compassVisibility = compassEnabled ? .adaptive : .hidden
    mlView.attributionButton.isHidden = !attributionEnabled
    mlView.isScrollEnabled = scrollEnabled
    mlView.isZoomEnabled = zoomEnabled
    mlView.isRotateEnabled = rotateEnabled
    mlView.isPitchEnabled = pitchEnabled

    if let url = styleURL, url != appliedStyleURL {
      appliedStyleURL = url
      if Mapstrix.accessToken == nil && (url.hasPrefix("mapstrix://") || url.hasPrefix("mapbox://")) {
        onDidFailLoadingMap(["message": "Mapstrix access token missing: set it in the config plugin or call Mapstrix.setAccessToken."])
      }
      if let uri = StyleURI(rawValue: url) {
        styleLoaded = false
        map.mapstrixMap.loadStyle(uri)
      }
    }

    sources = (parseJSON(sourcesJSON) as? [[String: Any]]) ?? []
    if styleLoaded, let style = mlView.style { syncSources(style) }

    applyUserLocation()
    applyCameraProp()
  }

  // MARK: Style, sources and layers

  func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
    styleLoaded = true
    appliedShapes = [:]
    appliedLayers = [:]
    syncSources(style)
    onDidFinishLoadingMap([:])
  }

  func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
    onDidFailLoadingMap(["message": error.localizedDescription])
  }

  private func syncSources(_ style: MLNStyle) {
    let wanted = Set(sources.compactMap { $0["id"] as? String })
    for (id, layers) in appliedLayers where !wanted.contains(id) {
      for l in layers { if let layer = style.layer(withIdentifier: l.id) { style.removeLayer(layer) } }
      if let source = style.source(withIdentifier: id) { style.removeSource(source) }
      appliedLayers[id] = nil
      appliedShapes[id] = nil
    }

    for spec in sources {
      guard let id = spec["id"] as? String else { continue }
      let shapeJSON = jsonString(spec["shape"] ?? ["type": "FeatureCollection", "features": []])
      let source: MLNShapeSource
      if let existing = style.source(withIdentifier: id) as? MLNShapeSource {
        source = existing
        if appliedShapes[id] != shapeJSON { source.shape = makeShape(shapeJSON) }
      } else {
        source = MLNShapeSource(identifier: id, shape: makeShape(shapeJSON), options: nil)
        style.addSource(source)
      }
      appliedShapes[id] = shapeJSON

      let layerSpecs = (spec["layers"] as? [[String: Any]]) ?? []
      let newIds = layerSpecs.compactMap { $0["id"] as? String }
      var old = appliedLayers[id] ?? []
      for l in old where !newIds.contains(l.id) {
        if let layer = style.layer(withIdentifier: l.id) { style.removeLayer(layer) }
      }
      old.removeAll { !newIds.contains($0.id) }
      var applied: [(id: String, spec: String)] = []
      for ls in layerSpecs {
        guard let lid = ls["id"] as? String else { continue }
        let specJSON = jsonString(ls)
        if let prev = old.first(where: { $0.id == lid }), prev.spec == specJSON, style.layer(withIdentifier: lid) != nil {
          applied.append((lid, specJSON))
          continue
        }
        if let existing = style.layer(withIdentifier: lid) { style.removeLayer(existing) }
        if let layer = makeLayer(ls, source: source) { insert(layer, spec: ls, into: style) }
        applied.append((lid, specJSON))
      }
      appliedLayers[id] = applied
    }
  }

  private func makeShape(_ json: String) -> MLNShape? {
    guard let data = json.data(using: .utf8) else { return nil }
    return try? MLNShape(data: data, encoding: String.Encoding.utf8.rawValue)
  }

  private func insert(_ layer: MLNStyleLayer, spec: [String: Any], into style: MLNStyle) {
    if let below = spec["belowLayerID"] as? String, let other = style.layer(withIdentifier: below) {
      style.insertLayer(layer, below: other)
    } else if let above = spec["aboveLayerID"] as? String, let other = style.layer(withIdentifier: above) {
      style.insertLayer(layer, above: other)
    } else {
      style.addLayer(layer)
    }
  }

  private func makeLayer(_ spec: [String: Any], source: MLNSource) -> MLNStyleLayer? {
    guard let id = spec["id"] as? String, let type = spec["type"] as? String else { return nil }
    let layer: MLNVectorStyleLayer
    switch type {
    case "line": layer = MLNLineStyleLayer(identifier: id, source: source)
    case "circle": layer = MLNCircleStyleLayer(identifier: id, source: source)
    case "fill": layer = MLNFillStyleLayer(identifier: id, source: source)
    case "symbol": layer = MLNSymbolStyleLayer(identifier: id, source: source)
    default: return nil
    }
    for (key, value) in (spec["style"] as? [String: Any]) ?? [:] { StyleValues.apply(key, value, to: layer) }
    if let filter = spec["filter"] as? [Any] { layer.predicate = NSPredicate(mglJSONObject: filter) }
    if let z = spec["minZoomLevel"] as? Double { layer.minimumZoomLevel = Float(z) }
    if let z = spec["maxZoomLevel"] as? Double { layer.maximumZoomLevel = Float(z) }
    return layer
  }

  // MARK: User location

  private func applyUserLocation() {
    let spec = parseJSON(userLocationJSON) as? [String: Any]
    let visible = (spec?["visible"] as? Bool) ?? false
    map.location.puckBearingEnabled = (spec?["showsUserHeadingIndicator"] as? Bool) ?? false
    let camera = parseJSON(cameraJSON) as? [String: Any]
    let follow = (camera?["followUserLocation"] as? Bool) ?? false
    map.location.showsPuck = visible || follow
    let mode: MLNUserTrackingMode = follow ? ((camera?["followHeading"] != nil) ? .followWithCourse : .follow) : .none
    if mlView.userTrackingMode != mode { mlView.setUserTrackingMode(mode, animated: true, completionHandler: nil) }
  }

  // MARK: Camera

  private func applyCameraProp() {
    // Props are applied together; setting the limits again could stop a running camera animation.
    guard cameraJSON != appliedCameraJSON else { return }
    appliedCameraJSON = cameraJSON
    guard let spec = parseJSON(cameraJSON) as? [String: Any] else { return }
    if let z = spec["minZoomLevel"] as? Double { mlView.minimumZoomLevel = z }
    if let z = spec["maxZoomLevel"] as? Double { mlView.maximumZoomLevel = z }
    if let mb = spec["maxBounds"] as? [String: Any], let ne = coordinate(mb["ne"]), let sw = coordinate(mb["sw"]) {
      map.mapstrixMap.setCameraBounds(southwest: sw, northeast: ne)
    }
    let firstCamera = !appliedDefaultCamera
    if firstCamera, let defaults = spec["defaultSettings"] as? [String: Any] {
      enqueueCamera { [weak self] in self?.applyStop(defaults, immediate: true) }
    }
    appliedDefaultCamera = true
    let revision = (spec["revision"] as? Int) ?? 0
    if revision != appliedCameraRevision, let stop = spec["stop"] as? [String: Any] {
      // The first camera of a new map jumps: animating from the default view looks like a glitch.
      enqueueCamera { [weak self] in self?.applyStop(stop, immediate: firstCamera) }
    }
    appliedCameraRevision = revision
    if (spec["followUserLocation"] as? Bool) == true, let z = spec["followZoomLevel"] as? Double {
      mlView.setZoomLevel(z, animated: true)
    }
  }

  func runCamera(_ json: String) {
    guard let stop = parseJSON(json) as? [String: Any] else { return }
    enqueueCamera { [weak self] in self?.applyStop(stop, immediate: false) }
  }

  private func enqueueCamera(_ block: @escaping () -> Void) {
    pendingCamera.append(block)
    flushCamera()
  }

  private func flushCamera() {
    guard bounds.width > 0, bounds.height > 0, !pendingCamera.isEmpty else { return }
    let blocks = pendingCamera
    pendingCamera = []
    blocks.forEach { $0() }
  }

  private func applyStop(_ s: [String: Any], immediate: Bool) {
    let mode = (s["animationMode"] as? String) ?? "easeTo"
    let ms = (s["animationDuration"] as? Double) ?? (mode == "flyTo" ? 2000 : 1000)
    let duration = (immediate || mode == "moveTo" || mode == "none") ? 0 : ms / 1000
    let heading = s["heading"] as? Double
    let pitch = s["pitch"] as? Double
    var options: CameraOptions
    if let b = s["bounds"] as? [String: Any], let ne = coordinate(b["ne"]), let sw = coordinate(b["sw"]) {
      let pad = insets(b, plus: s["padding"] as? [String: Any])
      options = map.mapstrixMap.camera(for: [sw, ne], padding: pad, bearing: heading ?? 0, pitch: pitch ?? 0)
    } else {
      options = CameraOptions(center: coordinate(s["centerCoordinate"]), zoom: s["zoomLevel"] as? Double, bearing: heading, pitch: pitch)
      if let p = s["padding"] as? [String: Any] { options.padding = insets(p, plus: nil) }
    }
    if duration <= 0 {
      map.camera.ease(to: options, duration: 0)
    } else if mode == "flyTo" {
      map.camera.fly(to: options, duration: duration)
    } else {
      map.camera.ease(to: options, duration: duration, curve: mode == "linearTo" ? .linear : .easeInEaseOut)
    }
  }

  func cameraState() -> [String: Any] {
    let b = mlView.visibleCoordinateBounds
    return [
      "center": [mlView.centerCoordinate.longitude, mlView.centerCoordinate.latitude],
      "zoom": mlView.zoomLevel,
      "heading": mlView.direction,
      "pitch": Double(mlView.camera.pitch),
      "bounds": ["ne": [b.ne.longitude, b.ne.latitude], "sw": [b.sw.longitude, b.sw.latitude]],
      "isGestureActive": gestureActive,
    ]
  }

  func mapView(_ mapView: MLNMapView, regionWillChangeWith reason: MLNCameraChangeReason, animated: Bool) {
    let gestures: MLNCameraChangeReason = [.gesturePan, .gesturePinch, .gestureRotate, .gestureZoomIn, .gestureZoomOut, .gestureOneFingerZoom, .gestureTilt]
    gestureActive = !reason.intersection(gestures).isEmpty
  }

  func mapViewRegionIsChanging(_ mapView: MLNMapView) {
    onCameraChanged(cameraState())
  }

  func mapView(_ mapView: MLNMapView, regionDidChangeWith reason: MLNCameraChangeReason, animated: Bool) {
    onMapIdle(cameraState())
    gestureActive = false
  }

  // MARK: Taps

  @objc private func handleTap(_ g: UITapGestureRecognizer) {
    guard g.state == .ended else { return }
    let point = g.location(in: mlView)
    let coord = mlView.convert(point, toCoordinateFrom: mlView)
    for spec in sources.reversed() where (spec["pressable"] as? Bool) == true {
      guard let id = spec["id"] as? String else { continue }
      let layerIds = Set((appliedLayers[id] ?? []).map(\.id))
      guard !layerIds.isEmpty else { continue }
      let h = CGFloat((spec["hitbox"] as? Double) ?? 12)
      let rect = CGRect(x: point.x - h, y: point.y - h, width: 2 * h, height: 2 * h)
      let features = mlView.visibleFeatures(in: rect, styleLayerIdentifiers: layerIds)
      if !features.isEmpty {
        onSourcePress([
          "sourceId": id,
          "features": jsonString(features.map { $0.geoJSONDictionary() }),
          "longitude": coord.longitude, "latitude": coord.latitude, "x": point.x, "y": point.y,
        ])
        return
      }
    }
    onPress(["longitude": coord.longitude, "latitude": coord.latitude, "x": point.x, "y": point.y])
  }

  @objc private func handleLongPress(_ g: UILongPressGestureRecognizer) {
    guard g.state == .began else { return }
    let point = g.location(in: mlView)
    let coord = mlView.convert(point, toCoordinateFrom: mlView)
    onLongPress(["longitude": coord.longitude, "latitude": coord.latitude, "x": point.x, "y": point.y])
  }

  // MARK: Helpers

  private func parseJSON(_ text: String) -> Any? {
    guard !text.isEmpty, let data = text.data(using: .utf8) else { return nil }
    return try? JSONSerialization.jsonObject(with: data)
  }

  private func jsonString(_ value: Any) -> String {
    guard JSONSerialization.isValidJSONObject(value), let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return "null" }
    return String(data: data, encoding: .utf8) ?? "null"
  }

  private func coordinate(_ value: Any?) -> CLLocationCoordinate2D? {
    guard let a = value as? [Double], a.count >= 2 else { return nil }
    return CLLocationCoordinate2D(latitude: a[1], longitude: a[0])
  }

  private func insets(_ a: [String: Any], plus b: [String: Any]?) -> UIEdgeInsets {
    func v(_ k: String) -> CGFloat { CGFloat(((a[k] as? Double) ?? 0) + ((b?[k] as? Double) ?? 0)) }
    return UIEdgeInsets(top: v("paddingTop"), left: v("paddingLeft"), bottom: v("paddingBottom"), right: v("paddingRight"))
  }
}

/// Turns @rnmapbox/maps-style layer style props into MapLibre iOS layer properties.
enum StyleValues {
  /// RN prop name → MapLibre iOS property name, where they differ.
  static let renames: [String: String] = [
    "textField": "text",
    "textFont": "textFontNames",
    "textSize": "textFontSize",
    "textMaxWidth": "maximumTextWidth",
    "textAllowOverlap": "textAllowsOverlap",
    "textIgnorePlacement": "textIgnoresPlacement",
    "textJustify": "textJustification",
    "textOptional": "textOptional",
    "lineDasharray": "lineDashPattern",
    "fillAntialias": "fillAntialiased",
  ]

  static func apply(_ key: String, _ value: Any, to layer: MLNStyleLayer) {
    if key == "visibility" {
      layer.isVisible = (value as? String) != "none"
      return
    }
    let name = renames[key] ?? key
    guard layer.responds(to: NSSelectorFromString(name)), let expression = expression(key, value) else { return }
    layer.setValue(expression, forKey: name)
  }

  static func expression(_ key: String, _ value: Any) -> NSExpression? {
    if let array = value as? [Any] {
      if key == "textFont" { return NSExpression(forConstantValue: array.compactMap { $0 as? String }) }
      if array.first is String { return NSExpression(mglJSONObject: array) }
      let numbers = array.compactMap { ($0 as? NSNumber)?.doubleValue }
      if key == "textOffset" || key == "iconOffset", numbers.count == 2 {
        return NSExpression(forConstantValue: NSValue(cgVector: CGVector(dx: numbers[0], dy: numbers[1])))
      }
      return NSExpression(forConstantValue: numbers.map { NSNumber(value: $0) })
    }
    if key.hasSuffix("Color"), let css = value as? String {
      guard let color = UIColor(css: css) else { return nil }
      return NSExpression(forConstantValue: color)
    }
    return NSExpression(forConstantValue: value)
  }
}

extension UIColor {
  /// `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(…)`, `rgba(…)` and a few names.
  convenience init?(css: String) {
    let s = css.trimmingCharacters(in: .whitespaces).lowercased()
    let names: [String: String] = ["white": "#ffffff", "black": "#000000", "red": "#ff0000", "green": "#008000", "blue": "#0000ff",
                                   "yellow": "#ffff00", "orange": "#ffa500", "purple": "#800080", "gray": "#808080", "grey": "#808080",
                                   "transparent": "#00000000"]
    if let hex = names[s] { self.init(css: hex); return }
    if s.hasPrefix("#") {
      var hex = String(s.dropFirst())
      if hex.count == 3 || hex.count == 4 { hex = hex.map { "\($0)\($0)" }.joined() }
      guard hex.count == 6 || hex.count == 8, let n = UInt64(hex, radix: 16) else { return nil }
      let hasAlpha = hex.count == 8
      let r = CGFloat((n >> (hasAlpha ? 24 : 16)) & 0xff) / 255
      let g = CGFloat((n >> (hasAlpha ? 16 : 8)) & 0xff) / 255
      let b = CGFloat((n >> (hasAlpha ? 8 : 0)) & 0xff) / 255
      let a = hasAlpha ? CGFloat(n & 0xff) / 255 : 1
      self.init(red: r, green: g, blue: b, alpha: a)
      return
    }
    if s.hasPrefix("rgb") {
      guard let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")") else { return nil }
      let parts = s[s.index(after: open)..<close].split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
      guard parts.count >= 3 else { return nil }
      self.init(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: parts.count > 3 ? parts[3] : 1)
      return
    }
    return nil
  }
}
