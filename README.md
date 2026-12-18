# @mapstrix/react-native-navigation

<p align="center"><img src="docs/navigation.gif" width="230" alt="Simulated drive in central London: search, route choice, then turn-by-turn navigation"><br><sub>Simulated drive, sped up. Map data © OpenStreetMap contributors.</sub></p>

Maps and full-screen turn-by-turn navigation for React Native (Expo), on the Mapstrix API. Navigation takes the same
props and events as `@pawan-pk/react-native-mapbox-navigation`, so switching is an import change plus a token. The map
(`MapView`, `Camera`, `ShapeSource`, layers) follows the API of `@rnmapbox/maps`.

Android and iOS (Expo SDK 54 / React Native 0.81 tested). Both platforms wrap Mapstrix's native SDKs.

## Install

```bash
npm install https://github.com/mapstrix/mapstrix-react-native/releases/download/v0.3.0/mapstrix-react-native-navigation-0.3.0.tgz
```

The npm registry release is coming soon. The tarball bundles the native Android and iOS SDKs.

`app.config.js`:

```js
plugins: [
  ['@mapstrix/react-native-navigation', { accessToken: process.env.EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN }],
],
```

Options: `accessToken` (falls back to `EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN`), `baseUrl` (falls back to
`EXPO_PUBLIC_MAPSTRIX_BASE_URL`, then the Mapstrix API). Then `npx expo prebuild` / `npx expo run:android`.

Android: the plugin adds the bundled Android SDK repository (`android/maven` in this package) to the app's Gradle
build, writes the token and base URL as string resources, and adds the location permissions. The SDK's manifest
adds a location foreground service that keeps guidance running in the background, with an ongoing notification
(next instruction and ETA). Ask for `POST_NOTIFICATIONS` at runtime on Android 13+ to show it, and fill in Play
Console's foreground service declaration (location, navigation).

iOS: the pod `MapstrixReactNative` compiles the iOS SDK's sources (`ios/MapstrixSDK`, copied from `sdk/ios`) with
MapLibre from CocoaPods. The plugin sets `MapstrixAccessToken` / `MapstrixBaseURL`, `NSLocationWhenInUseUsageDescription`
(the `locationUsageDescription` option sets it when Info.plist has none yet), the `audio` background mode for voice prompts and the
`location` background mode for guidance with the screen locked (`backgroundLocation: false` leaves it out).
Apps built with Xcode 27 must adopt the UIScene life cycle to launch on iOS 27 (Expo 54's template does not).

## Use

```tsx
import MapstrixNavigation from '@mapstrix/react-native-navigation';

<MapstrixNavigation
  style={{ flex: 1 }}
  startOrigin={{ latitude: 51.5079, longitude: -0.128 }}
  destination={{ latitude: 51.5031, longitude: -0.1132, title: 'Waterloo' }}
  waypoints={[{ latitude: 51.5007, longitude: -0.1218, name: 'Westminster Bridge', separatesLegs: false }]}
  language="en"
  distanceUnit="imperial"
  showCancelButton
  onLocationChange={({ latitude, longitude, heading, accuracy }) => {}}
  onRouteProgressChange={({ distanceTraveled, durationRemaining, fractionTraveled, distanceRemaining }) => {}}
  onError={({ message }) => {}}
  onCancelNavigation={() => {}}
  onArrive={({ latitude, longitude, name, index }) => {}}
/>
```

Up to about 100 waypoints (Mapbox allows 25).

### Map

```tsx
import { Camera, LineLayer, MapView, ShapeSource, StyleURL, UserLocation } from '@mapstrix/react-native-navigation';

<MapView style={{ flex: 1 }} styleURL={StyleURL.Light} onPress={(f) => console.log(f.geometry.coordinates)}>
  <Camera defaultSettings={{ centerCoordinate: [-0.1276, 51.5072], zoomLevel: 12 }} />
  <UserLocation />
  <ShapeSource id="route" shape={routeFeature}>
    <LineLayer id="route-line" style={{ lineColor: '#2a7de1', lineWidth: 6, lineCap: 'round' }} />
  </ShapeSource>
</MapView>
```

Supported: `MapView` (style URL, gestures, compass, press, long press, camera and idle events), `Camera` (declarative
stops, `defaultSettings`, bounds, follow user, ref `setCamera` / `fitBounds` / `flyTo` / `moveTo` / `zoomTo`),
`UserLocation`, `ShapeSource` (GeoJSON, `onPress`), `LineLayer`, `CircleLayer`, `FillLayer`, `SymbolLayer` (camelCase
style props, expressions, filters, zoom range, `belowLayerID` / `aboveLayerID`) and `Mapstrix.setAccessToken`. Not yet:
vector and raster sources, images, marker views. `offlineManager` downloads map areas. Coordinates are `[longitude, latitude]`.

## Migrating from `@pawan-pk/react-native-mapbox-navigation`

1. Replace the import: `import MapboxNavigation from '@mapstrix/react-native-navigation'`.
2. Replace the `with-mapbox-navigation` plugin with this one and a Mapstrix token. The Mapbox downloads token is no
   longer needed.
3. Optional: remove waypoint sampling down to 25 points.

| Prop / event | Status |
|---|---|
| `startOrigin`, `destination` (+ `title`), `waypoints` (`name`, `separatesLegs`), `separateLegs` | ✅ |
| `language`, `distanceUnit`, `mute`, `showCancelButton`, `shouldSimulateRoute` | ✅ (simulation works on Android too) |
| `onLocationChange`, `onRouteProgressChange`, `onError`, `onCancelNavigation`, `onArrive` | ✅ same payloads |
| `showsEndOfRouteFeedback`, `hideStatusView` | accepted, no effect |
| `travelMode` (`driving`, `driving-traffic`, `walking`, `cycling`) | ✅ |
| `accessToken`, `baseUrl` | Mapstrix extras: override the plugin values per view |

Differences: no notification permission prompt (the app asks for it; see Android above). `onArrive` fires for each stop (`separatesLegs: true`) and for the destination.

## Develop

```bash
npm run build:android-sdk          # build ../android into android/maven
npm run build:ios-sdk              # copy ../ios/Sources into ios/MapstrixSDK (npm pack runs both)
cd example && npm install && npm run pack-sdk
npx expo prebuild -p android && cd android && ./gradlew :app:assembleRelease
npx expo prebuild -p ios && cd ios && pod install   # then xcodebuild the workspace for a simulator
```

The example drives a simulated route across central London. Put `EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN=…` in
`example/.env` (git-ignored).
