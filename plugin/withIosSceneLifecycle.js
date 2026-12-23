/**
 * Moves the iOS app to the UIScene life cycle.
 *
 * Apps linked against the iOS 27 SDK (Xcode 27) are killed at launch on iOS 27 unless they adopt
 * scenes (`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`). Expo SDK 54's
 * AppDelegate template predates that, so this plugin rewrites the generated AppDelegate class
 * and adds a SceneDelegate and the scene manifest.
 *
 * What it keeps from the template, and why:
 * - React Native starts, then `super.application(_:didFinishLaunchingWithOptions:)` runs the Expo
 *   subscribers, in that order: expo-dev-launcher's setup depends on it.
 * - When iOS relaunches the app in the background for a location event, no scene connects, so
 *   React Native starts at once in a window without a scene. Background location tracking needs
 *   the JS runtime. A short fallback covers any other launch without a scene.
 * - Otherwise React Native starts when the scene connects, so the launch URL or universal link
 *   (which now arrives with the scene, not in launchOptions) is passed in launchOptions and
 *   `Linking.getInitialURL()` still sees it.
 * - Scene events are forwarded to the existing app delegate methods: URLs, user activities and
 *   the active / background transitions the Expo subscribers listen for.
 *
 * Fails the prebuild if the template has changed, rather than silently shipping a build that
 * crashes on launch. For Expo SDK 54; newer versions may handle scenes themselves. Optional: add it as
 * '@mapstrix/react-native-navigation/scene-lifecycle' if your app has no scenes yet. CarPlay needs them too.
 */

const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const APP_DELEGATE_CLASS = /(?:@UIApplicationMain|@main)\s*\npublic class AppDelegate: ExpoAppDelegate \{[\s\S]*?\n\}\n(?=\s*class ReactNativeDelegate)/;

const SCENE_APP_DELEGATE = `@UIApplicationMain
public class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  // @scene-lifecycle: added by @mapstrix/react-native-navigation/scene-lifecycle
  private var pendingLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?
  private var reactNativeStarted = false

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    bindReactNativeFactory(factory)

    pendingLaunchOptions = launchOptions
    if launchOptions?[.location] != nil {
      // Relaunched in the background for a location event: no scene will connect.
      startReactNativeApp(in: UIWindow(frame: UIScreen.main.bounds), launchOptions: launchOptions)
    } else {
      // A scene normally connects straight after this returns. If none does, start anyway so
      // background work still has a JS runtime; a scene connecting later adopts the window.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
        guard let self, !self.reactNativeStarted else { return }
        self.startReactNativeApp(in: UIWindow(frame: UIScreen.main.bounds), launchOptions: self.pendingLaunchOptions)
      }
    }
    return true
  }

  /// Starts React Native in \`window\`, then runs the Expo subscribers' launch hooks. Runs once.
  func startReactNativeApp(in window: UIWindow, launchOptions: [UIApplication.LaunchOptionsKey: Any]?) {
    guard !reactNativeStarted, let factory = reactNativeFactory else { return }
    reactNativeStarted = true
    self.window = window
#if os(iOS) || os(tvOS)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
    _ = super.application(UIApplication.shared, didFinishLaunchingWithOptions: launchOptions)
  }

  /// Called by SceneDelegate when the window scene connects. Returns the scene's window.
  func connectScene(_ windowScene: UIWindowScene, options connectionOptions: UIScene.ConnectionOptions) -> UIWindow {
    if reactNativeStarted, let window {
      // Started without a scene (background launch): move the window onto the scene.
      window.windowScene = windowScene
      window.makeKeyAndVisible()
      openURLContexts(connectionOptions.urlContexts)
      connectionOptions.userActivities.forEach { continueUserActivity($0) }
      return window
    }

    var launchOptions = pendingLaunchOptions ?? [:]
    if let context = connectionOptions.urlContexts.first {
      launchOptions[.url] = context.url
      if let source = context.options.sourceApplication {
        launchOptions[.sourceApplication] = source
      }
    }
    if let activity = connectionOptions.userActivities.first {
      launchOptions[.userActivityDictionary] = [
        "UIApplicationLaunchOptionsUserActivityKey": activity,
        UIApplication.LaunchOptionsKey.userActivityType.rawValue: activity.activityType,
      ]
    }

    let window = UIWindow(windowScene: windowScene)
    startReactNativeApp(in: window, launchOptions: launchOptions.isEmpty ? nil : launchOptions)
    if !window.isKeyWindow {
      window.makeKeyAndVisible()
    }
    return window
  }

  func openURLContexts(_ contexts: Set<UIOpenURLContext>) {
    for context in contexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [
        .openInPlace: context.options.openInPlace,
      ]
      if let source = context.options.sourceApplication {
        options[.sourceApplication] = source
      }
      if let annotation = context.options.annotation {
        options[.annotation] = annotation
      }
      _ = application(UIApplication.shared, open: context.url, options: options)
    }
  }

  func continueUserActivity(_ activity: NSUserActivity) {
    _ = application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
  }

  // Linking API
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return super.application(app, open: url, options: options) || RCTLinkingManager.application(app, open: url, options: options)
  }

  // Universal Links
  public override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let result = RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
    return super.application(application, continue: userActivity, restorationHandler: restorationHandler) || result
  }
}

/// The app's single window scene. Hands everything to AppDelegate, which owns React Native.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  private var appDelegate: AppDelegate? {
    UIApplication.shared.delegate as? AppDelegate
  }

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    guard let windowScene = scene as? UIWindowScene, let appDelegate else { return }
    window = appDelegate.connectScene(windowScene, options: connectionOptions)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    appDelegate?.openURLContexts(URLContexts)
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    appDelegate?.continueUserActivity(userActivity)
  }

  // Under scenes UIKit no longer calls these on the app delegate; the Expo subscribers need them.
  func sceneDidBecomeActive(_ scene: UIScene) {
    appDelegate?.applicationDidBecomeActive(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    appDelegate?.applicationWillResignActive(UIApplication.shared)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    appDelegate?.applicationWillEnterForeground(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    appDelegate?.applicationDidEnterBackground(UIApplication.shared)
  }
}
`;

function applySceneLifecycle(contents) {
  if (contents.includes('@scene-lifecycle')) return contents;
  if (!APP_DELEGATE_CLASS.test(contents)) {
    throw new Error(
      '[@mapstrix/react-native-navigation/scene-lifecycle] The generated AppDelegate.swift no longer matches the Expo SDK 54 ' +
        'template, so this plugin cannot change it. Newer Expo versions may handle scenes themselves: try without it.',
    );
  }
  return contents.replace(APP_DELEGATE_CLASS, SCENE_APP_DELEGATE);
}

const withIosSceneLifecycle = (config) => {
  config = withAppDelegate(config, (cfg) => {
    if (cfg.modResults.language !== 'swift') {
      throw new Error('[@mapstrix/react-native-navigation/scene-lifecycle] Expected a Swift AppDelegate.');
    }
    cfg.modResults.contents = applySceneLifecycle(cfg.modResults.contents);
    return cfg;
  });

  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return cfg;
  });

  return config;
};

module.exports = withIosSceneLifecycle;
module.exports.applySceneLifecycle = applySceneLifecycle;
