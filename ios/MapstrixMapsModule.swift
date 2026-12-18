import CoreLocation
import ExpoModulesCore

struct OfflinePackRecord: Record {
  @Field var styleURLs: [String] = []
  @Field var west: Double = 0
  @Field var south: Double = 0
  @Field var east: Double = 0
  @Field var north: Double = 0
  @Field var minZoom: Int = 0
  @Field var maxZoom: Int = 15
}

/// `MapView` for React Native, plus `Mapstrix.setAccessToken`. The JS components (Camera, ShapeSource, layers…)
/// are collected into the `camera`, `sources` and `userLocation` JSON props.
public class MapstrixMapsModule: Module {
  private var offlineLoads: [String: Cancelable] = [:]

  private static func offlineStatus(_ r: TileRegion) -> [String: Any] {
    [
      "name": r.id, "state": r.isComplete ? "complete" : "inactive", "completedResourceCount": Double(r.completedResourceCount),
      "requiredResourceCount": Double(r.requiredResourceCount), "completedResourceSize": Double(r.completedResourceSize),
      "precise": true, "metadata": r.metadata ?? "",
    ]
  }

  private static func settle(_ promise: Promise, _ result: Result<Void, Error>) {
    switch result {
    case .success: promise.resolve(nil)
    case .failure(let error): promise.reject("ERR_MAPSTRIX_OFFLINE", error.localizedDescription)
    }
  }

  public func definition() -> ModuleDefinition {
    Name("MapstrixMaps")

    Function("setAccessToken") { (token: String, baseUrl: String?) in
      Mapstrix.configure(accessToken: token, baseURL: baseUrl.flatMap(URL.init(string:)) ?? Mapstrix.baseURL)
    }
    Function("getAccessToken") { () -> String? in Mapstrix.accessToken }

    // offlineManager (src/maps/offline.ts)
    Events("onOfflineProgress", "onOfflineError")

    AsyncFunction("offlineLoad") { (name: String, pack: OfflinePackRecord, metadata: String) in
      let manager = OfflineManager()
      let zooms = UInt8(clamping: min(pack.minZoom, pack.maxZoom))...UInt8(clamping: pack.maxZoom)
      let options = TileRegionLoadOptions(
        southwest: CLLocationCoordinate2D(latitude: pack.south, longitude: pack.west),
        northeast: CLLocationCoordinate2D(latitude: pack.north, longitude: pack.east),
        descriptors: pack.styleURLs.compactMap(StyleURI.init(rawValue:)).map {
          manager.createTilesetDescriptor(for: TilesetDescriptorOptions(styleURI: $0, zoomRange: zooms))
        },
        metadata: metadata
      )
      self.offlineLoads[name] = TileStore.default.loadTileRegion(forId: name, loadOptions: options, progress: { [weak self] p in
        self?.sendEvent("onOfflineProgress", [
          "name": name, "state": "active", "completedResourceCount": Double(p.completedResourceCount),
          "requiredResourceCount": Double(p.requiredResourceCount), "completedResourceSize": Double(p.completedResourceSize),
          "precise": p.isRequiredResourceCountPrecise,
        ])
      }, onError: { [weak self] error in
        self?.sendEvent("onOfflineError", ["name": name, "message": error.localizedDescription, "fatal": false])
      }, completion: { [weak self] result in
        switch result {
        case .success(let region): self?.sendEvent("onOfflineProgress", Self.offlineStatus(region))
        case .failure(TileRegionError.canceled): break
        case .failure(let error): self?.sendEvent("onOfflineError", ["name": name, "message": error.localizedDescription, "fatal": true])
        }
      })
    }.runOnQueue(.main)

    AsyncFunction("offlinePause") { (name: String) in
      self.offlineLoads.removeValue(forKey: name)?.cancel()
    }.runOnQueue(.main)

    AsyncFunction("offlineList") { (promise: Promise) in
      TileStore.default.allTileRegions { result in
        switch result {
        case .success(let regions): promise.resolve(regions.map(Self.offlineStatus))
        case .failure(let error): promise.reject("ERR_MAPSTRIX_OFFLINE", error.localizedDescription)
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("offlineRemove") { (name: String, promise: Promise) in
      self.offlineLoads.removeValue(forKey: name)
      TileStore.default.removeTileRegion(forId: name) { Self.settle(promise, $0) }
    }.runOnQueue(.main)

    AsyncFunction("offlineInvalidate") { (name: String, promise: Promise) in
      TileStore.default.invalidateTileRegion(forId: name) { Self.settle(promise, $0) }
    }.runOnQueue(.main)

    AsyncFunction("setMaximumAmbientCacheSize") { (bytes: Double, promise: Promise) in
      OfflineManager().setMaximumAmbientCacheSize(UInt(max(bytes, 0))) { Self.settle(promise, $0.map(Result.failure) ?? .success(())) }
    }.runOnQueue(.main)
    AsyncFunction("clearAmbientCache") { (promise: Promise) in
      OfflineManager().clearAmbientCache { Self.settle(promise, $0.map(Result.failure) ?? .success(())) }
    }.runOnQueue(.main)
    AsyncFunction("invalidateAmbientCache") { (promise: Promise) in
      OfflineManager().invalidateAmbientCache { Self.settle(promise, $0.map(Result.failure) ?? .success(())) }
    }.runOnQueue(.main)

    View(MapstrixMapView.self) {
      Events("onPress", "onLongPress", "onCameraChanged", "onMapIdle", "onDidFinishLoadingMap", "onDidFailLoadingMap", "onSourcePress")

      Prop("styleURL") { (view: MapstrixMapView, value: String?) in view.styleURL = value }
      Prop("sources") { (view: MapstrixMapView, value: String?) in view.sourcesJSON = value ?? "[]" }
      Prop("camera") { (view: MapstrixMapView, value: String?) in view.cameraJSON = value ?? "" }
      Prop("userLocation") { (view: MapstrixMapView, value: String?) in view.userLocationJSON = value ?? "" }
      Prop("compassEnabled") { (view: MapstrixMapView, value: Bool?) in view.compassEnabled = value ?? false }
      Prop("attributionEnabled") { (view: MapstrixMapView, value: Bool?) in view.attributionEnabled = value ?? true }
      Prop("scrollEnabled") { (view: MapstrixMapView, value: Bool?) in view.scrollEnabled = value ?? true }
      Prop("zoomEnabled") { (view: MapstrixMapView, value: Bool?) in view.zoomEnabled = value ?? true }
      Prop("rotateEnabled") { (view: MapstrixMapView, value: Bool?) in view.rotateEnabled = value ?? true }
      Prop("pitchEnabled") { (view: MapstrixMapView, value: Bool?) in view.pitchEnabled = value ?? true }

      OnViewDidUpdateProps { (view: MapstrixMapView) in view.applyProps() }

      AsyncFunction("setCamera") { (view: MapstrixMapView, json: String) in
        view.runCamera(json)
      }.runOnQueue(.main)

      AsyncFunction("getCameraState") { (view: MapstrixMapView) -> [String: Any] in
        view.cameraState()
      }.runOnQueue(.main)
    }
  }
}
