<p align="center"><a href="https://mapstrix.com"><img src="docs/banner.png" alt="Mapstrix React Native SDK" width="100%"></a></p>

[![License](https://img.shields.io/badge/license-Apache--2.0-4b2fd0)](LICENSE)
[![Expo](https://img.shields.io/badge/Expo-53+-4b2fd0)](https://mapstrix.com/docs/react-native)
[![platforms](https://img.shields.io/badge/platforms-iOS_%7C_Android-4b2fd0)](https://mapstrix.com/docs/react-native)
[![Release](https://img.shields.io/github/v/release/Mapstrix/mapstrix-react-native?color=4b2fd0)](https://github.com/Mapstrix/mapstrix-react-native/releases)

The Mapstrix React Native SDK adds maps and voice-guided turn-by-turn navigation to Expo and React Native apps in the United
Kingdom. Navigation takes the same props and events as `@pawan-pk/react-native-mapbox-navigation`, and the map components
follow `@rnmapbox/maps`, so switching is mostly a change of imports and a token.

**[Documentation](https://mapstrix.com/docs/react-native)** · **[Quickstart](https://mapstrix.com/docs/quickstart)** · **[Get a free token](https://mapstrix.com/portal/login)** · **[Pricing](https://mapstrix.com/pricing)**

<p align="center"><img src="docs/navigation.gif" width="230" alt="Simulated drive in central London: search, route choice, then turn-by-turn navigation"><br><sub>Simulated drive, sped up. Map data © OpenStreetMap contributors.</sub></p>

## Features

- Full-screen navigation in one component: banners, voice, route line and arrival time
- Automatic rerouting, and guidance that continues with the screen locked
- Up to 100 points per route (Mapbox allows 25)
- `MapView`, `Camera`, `ShapeSource` and layers for your own maps, with offline map areas
- Built on the native [iOS](https://github.com/Mapstrix/mapstrix-ios) and [Android](https://github.com/Mapstrix/mapstrix-android) SDKs, which are included
- An Expo config plugin that does the native setup

## Install

```bash
npm install https://github.com/mapstrix/mapstrix-react-native/releases/download/v0.3.0/mapstrix-react-native-navigation-0.3.0.tgz
```

A release on npm is coming. Then add the plugin to `app.config.js`:

```js
plugins: [
  ['@mapstrix/react-native-navigation', { accessToken: process.env.EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN }],
],
```

Options: `accessToken` (falls back to `EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN`), `baseUrl` (falls back to
`EXPO_PUBLIC_MAPSTRIX_BASE_URL`, then the Mapstrix API). Then `npx expo prebuild` / `npx expo run:android`.

Tested with Expo SDK 54 and React Native 0.81. It has native code, so it doesn't run in Expo Go.

## Navigation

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

## Maps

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

<details>
<summary><b>What the plugin sets up</b></summary>

**Android:** adds the Android SDK that comes with this package to your Gradle build, saves the token and base URL as string
resources, and adds the location permissions. A location foreground service keeps guidance running in the background, with a
notification that shows the next instruction and arrival time. Ask for `POST_NOTIFICATIONS` at runtime on Android 13 and later to
show it, and fill in the foreground service declaration (location, navigation) in Play Console.

**iOS:** sets the token and base URL, a location permission message if you have none (`locationUsageDescription` changes it), the
`audio` background mode for voice, and the `location` background mode for guidance with the screen locked
(`backgroundLocation: false` leaves it out). MapLibre comes from CocoaPods. Apps built with Xcode 27 must adopt the UIScene life
cycle to launch on iOS 27, which Expo 54's template does not.

</details>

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

There is a [step-by-step migration guide](https://mapstrix.com/docs/migration/react-native) too.

## Good to know

- **Coverage:** the United Kingdom only. Requests elsewhere return no route.
- **No live traffic:** routes use typical road speeds.
- **Attribution:** every map must show "© OpenStreetMap contributors". The SDK does this for you.
- **Not yet:** lane guidance, marker views, raster sources and images.

## Help and contributing

Found a bug or missing something? [Open an issue](../../issues/new/choose). For account questions, email
[support@mapstrix.com](mailto:support@mapstrix.com). Please report security problems
[privately](https://github.com/Mapstrix/.github/blob/main/SECURITY.md). Before you send a pull request, read the
[contributing guide](https://github.com/Mapstrix/.github/blob/main/CONTRIBUTING.md).

## Licence

[Apache-2.0](LICENSE). Maps are drawn by [MapLibre Native](https://github.com/maplibre/maplibre-native), used unmodified.
Mapbox is a trademark of Mapbox, Inc. Mapstrix is not affiliated with Mapbox.

## Build the SDK

```bash
npm run build:android-sdk          # build ../android into android/maven
npm run build:ios-sdk              # copy ../ios/Sources into ios/MapstrixSDK (npm pack runs both)
cd example && npm install && npm run pack-sdk
npx expo prebuild -p android && cd android && ./gradlew :app:assembleRelease
npx expo prebuild -p ios && cd ios && pod install   # then xcodebuild the workspace for a simulator
```

The example drives a simulated route across central London. Put `EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN=…` in
`example/.env` (git-ignored).
