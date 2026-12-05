const { withAppDelegate, withInfoPlist } = require('@expo/config-plugins');

// Apps built with the iOS 27 SDK must adopt the UIScene life cycle or UIKit
// traps at launch (_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
// Expo only ships scene support from SDK 58; delete this plugin when upgrading.
//
// The window must be created from the UIWindowScene, so React Native starts in
// SceneDelegate. UIKit stops calling the app delegate's URL and lifecycle
// methods under scenes, so SceneDelegate forwards them to it: that keeps the
// Expo subscriber chain (expo-linking's initial URL, notifications) working.
const MARKER = '// runstamp-scene-lifecycle';

const WINDOW_RE = /^[ \t]*window = UIWindow\(frame: UIScreen\.main\.bounds\)\r?\n/m;
const START_RN_RE =
  /^[ \t]*factory\.startReactNative\(\r?\n[\s\S]*?launchOptions: launchOptions\)\r?\n/m;
const WINDOW_PROP = '  var window: UIWindow?\n';

const SCENE_DELEGATE = `
${MARKER}
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          let factory = appDelegate.reactNativeFactory else {
      return
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    appDelegate.window = window

    // Linking.getInitialURL() reads the launch options, and UIKit now delivers
    // a cold-start URL in connectionOptions instead.
    var launchOptions = appDelegate.launchOptions ?? [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
    }

    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)

    for context in connectionOptions.urlContexts {
      Self.open(context)
    }
    for activity in connectionOptions.userActivities {
      _ = appDelegate.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      Self.open(context)
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    _ = UIApplication.shared.delegate?.application?(
      UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    UIApplication.shared.delegate?.applicationDidBecomeActive?(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    UIApplication.shared.delegate?.applicationWillResignActive?(UIApplication.shared)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    UIApplication.shared.delegate?.applicationWillEnterForeground?(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    UIApplication.shared.delegate?.applicationDidEnterBackground?(UIApplication.shared)
  }

  private static func open(_ context: UIOpenURLContext) {
    var options: [UIApplication.OpenURLOptionsKey: Any] = [
      .openInPlace: context.options.openInPlace
    ]
    if let source = context.options.sourceApplication {
      options[.sourceApplication] = source
    }
    if let annotation = context.options.annotation {
      options[.annotation] = annotation
    }
    _ = UIApplication.shared.delegate?.application?(UIApplication.shared, open: context.url, options: options)
  }
}
`;

function withSceneAppDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) return cfg;

    for (const [re, what] of [
      [WINDOW_RE, 'window creation'],
      [START_RN_RE, 'startReactNative call'],
    ]) {
      if (!re.test(contents)) {
        throw new Error(`withSceneLifecycle: AppDelegate.swift has no ${what}; the Expo template changed.`);
      }
    }
    if (!contents.includes(WINDOW_PROP)) {
      throw new Error("withSceneLifecycle: AppDelegate.swift has no window property; the Expo template changed.");
    }

    // Matched separately: @react-native-firebase/app injects FirebaseApp.configure()
    // between them, and that still has to run in didFinishLaunching.
    contents = contents
      .replace(WINDOW_RE, '    self.launchOptions = launchOptions\n')
      .replace(START_RN_RE, '')
      .replace(WINDOW_PROP, `${WINDOW_PROP}  var launchOptions: [UIApplication.LaunchOptionsKey: Any]?\n`);

    // Appended rather than added as a file so no Xcode project edits are needed.
    cfg.modResults.contents = contents + SCENE_DELEGATE;
    return cfg;
  });
}

function withSceneManifest(config) {
  return withInfoPlist(config, (cfg) => {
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
}

module.exports = function withSceneLifecycle(config) {
  return withSceneManifest(withSceneAppDelegate(config));
};
