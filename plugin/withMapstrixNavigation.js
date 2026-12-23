// Expo config plugin for @mapstrix/react-native-navigation.
//   plugins: [['@mapstrix/react-native-navigation', { accessToken: 'pk.…', baseUrl: 'https://…' }]]
// Android: adds the SDK's bundled Maven repository, the token and base URL as string resources,
// and location permissions (the SDK's manifest adds the location foreground service that keeps guidance
// running in the background). iOS: MapstrixAccessToken / MapstrixBaseURL, the location usage text and the audio
// (voice prompts over other audio) and location (guidance with the screen locked) background modes.
// Pass backgroundLocation: false to leave out the iOS location mode.
// androidAuto: true shows them on Android Auto; `setCarRoutes` fills the route list on both.
// carPlay: true shows driving trips on the car screen (needs Apple's CarPlay navigation entitlement and an app with scenes).
const { AndroidConfig, IOSConfig, withAndroidManifest, withEntitlementsPlist, withFinalizedMod, withGradleProperties, withInfoPlist, withProjectBuildGradle, withStringsXml, createRunOncePlugin } = require('expo/config-plugins');

const { readFileSync, writeFileSync } = require('node:fs');
const { createRequire } = require('node:module');

const pkg = require('../package.json');
const REPO_MARKER = '// @mapstrix/react-native-navigation maven';
const REPO = `${REPO_MARKER}
    maven { url = uri(new File(["node", "--print", "require.resolve('@mapstrix/react-native-navigation/package.json')"].execute(null, rootDir).text.trim()).getParentFile().absolutePath + "/android/maven") }`;

function withRepository(config) {
  return withProjectBuildGradle(config, (c) => {
    if (c.modResults.language !== 'groovy') throw new Error('@mapstrix/react-native-navigation: expected android/build.gradle in Groovy');
    let src = c.modResults.contents;
    if (!src.includes(REPO_MARKER)) {
      const m = src.match(/allprojects\s*\{\s*repositories\s*\{/);
      if (!m) throw new Error('@mapstrix/react-native-navigation: allprojects { repositories { } } not found in android/build.gradle');
      src = src.replace(m[0], `${m[0]}\n    ${REPO}`);
    }
    c.modResults.contents = src;
    return c;
  });
}

function withStrings(config, { accessToken, baseUrl }) {
  return withStringsXml(config, (c) => {
    const set = (name, value) => {
      if (value) {
        c.modResults = AndroidConfig.Strings.setStringItem([{ $: { name, translatable: 'false' }, _: value }], c.modResults);
      } else {
        c.modResults = AndroidConfig.Strings.removeStringItem(name, c.modResults);
      }
    };
    set('mapstrix_access_token', accessToken);
    set('mapstrix_base_url', baseUrl);
    return c;
  });
}

function withPermissions(config) {
  return withAndroidManifest(config, (c) => {
    AndroidConfig.Permissions.ensurePermissions(c.modResults, [
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.INTERNET',
    ]);
    return c;
  });
}

function withIosInfoPlist(config, { accessToken, baseUrl, locationUsageDescription, backgroundLocation }) {
  return withInfoPlist(config, (c) => {
    const plist = c.modResults;
    if (accessToken) plist.MapstrixAccessToken = accessToken;
    else delete plist.MapstrixAccessToken;
    if (baseUrl) plist.MapstrixBaseURL = baseUrl;
    else delete plist.MapstrixBaseURL;
    plist.NSLocationWhenInUseUsageDescription =
      plist.NSLocationWhenInUseUsageDescription ?? locationUsageDescription ?? 'Your location is used for turn-by-turn navigation.';
    const modes = new Set(plist.UIBackgroundModes ?? []);
    modes.add('audio');
    if (backgroundLocation) modes.add('location');
    plist.UIBackgroundModes = [...modes];
    return c;
  });
}

/** Adds the CarPlay scene next to the app's own ones. */
function addCarPlayScene(plist) {
  const manifest = plist.UIApplicationSceneManifest ?? {};
  const scenes = manifest.UISceneConfigurations ?? {};
  if (!scenes.UIWindowSceneSessionRoleApplication?.length) {
    throw new Error(
      '[@mapstrix/react-native-navigation] carPlay needs an app that uses the iOS scene life cycle, or its phone screen stays black. ' +
        "On Expo SDK 54, add '@mapstrix/react-native-navigation/scene-lifecycle' to your plugins.",
    );
  }
  return {
    ...plist,
    UIApplicationSceneManifest: {
      ...manifest,
      UIApplicationSupportsMultipleScenes: true,
      UISceneConfigurations: {
        ...scenes,
        CPTemplateApplicationSceneSessionRoleApplication: [
          {
            UISceneClassName: 'CPTemplateApplicationScene',
            UISceneConfigurationName: 'MapstrixCarPlay',
            UISceneDelegateClassName: 'MapstrixCarPlaySceneDelegate',
          },
        ],
      },
    },
  };
}

function withCarPlay(config) {
  config = withEntitlementsPlist(config, (c) => {
    c.modResults['com.apple.developer.carplay-maps'] = true;
    return c;
  });
  // Last of all: plugins that set up the app's scenes replace the whole manifest, whatever order they are listed in.
  return withFinalizedMod(config, [
    'ios',
    (c) => {
      // Expo's own plist library, found from Expo so that strict installs (pnpm) work too.
      const fromExpo = createRequire(require.resolve('expo/package.json'));
      const plistFormat = createRequire(fromExpo.resolve('@expo/config-plugins'))('@expo/plist').default;
      const file = IOSConfig.Paths.getInfoPlistPath(c.modRequest.projectRoot);
      writeFileSync(file, plistFormat.build(addCarPlayScene(plistFormat.parse(readFileSync(file, 'utf8')))));
      return c;
    },
  ]);
}

const CAR_NAVIGATE = 'androidx.car.app.action.NAVIGATE';

/** Lets the voice assistant send "navigate to …" to the app: Android Auto looks for this filter on the phone's activity. */
function addNavigateFilter(manifest) {
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  activity['intent-filter'] ??= [];
  if (!activity['intent-filter'].some((f) => f.action?.some((a) => a.$['android:name'] === CAR_NAVIGATE))) {
    activity['intent-filter'].push({
      action: [{ $: { 'android:name': CAR_NAVIGATE } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:scheme': 'geo' } }],
    });
  }
  return manifest;
}

function withAndroidAuto(config, enabled) {
  const key = 'mapstrix.androidAuto';
  config = withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.key !== key);
    if (enabled) c.modResults.push({ type: 'property', key, value: 'true' });
    return c;
  });
  if (!enabled) return config;
  return withAndroidManifest(config, (c) => {
    c.modResults = addNavigateFilter(c.modResults);
    return c;
  });
}

function withMapstrixNavigation(config, props = {}) {
  const accessToken = props.accessToken ?? process.env.EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN;
  const baseUrl = props.baseUrl ?? process.env.EXPO_PUBLIC_MAPSTRIX_BASE_URL;
  if (!accessToken) console.warn('[@mapstrix/react-native-navigation] No accessToken: pass one to the plugin or the accessToken prop.');
  config = withRepository(config);
  config = withStrings(config, { accessToken, baseUrl });
  config = withPermissions(config);
  config = withIosInfoPlist(config, { accessToken, baseUrl, locationUsageDescription: props.locationUsageDescription,
    backgroundLocation: props.backgroundLocation !== false,
  });
  config = withAndroidAuto(config, props.androidAuto === true);
  if (props.carPlay) config = withCarPlay(config);
  return config;
}

module.exports = createRunOncePlugin(withMapstrixNavigation, pkg.name, pkg.version);
module.exports.addCarPlayScene = addCarPlayScene;
