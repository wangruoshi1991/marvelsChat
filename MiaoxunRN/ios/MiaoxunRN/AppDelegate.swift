import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  /// SceneDelegate creates and owns the window; this reference is kept so that
  /// code reading UIApplication.shared.delegate?.window still works.
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
#if DEBUG
    // Debug builds use the embedded bundle without a Metro server.
    RCTBundleURLProviderAllowPackagerServerAccess(false)
    RCTDevLoadingViewSetEnabled(false)
#endif

    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    // Window creation and startReactNative are deferred to SceneDelegate,
    // which runs after the scene connects to its UIWindowScene.
    return true
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    guard let bundleURL = Bundle.main.url(forResource: "main", withExtension: "jsbundle") else {
      fatalError("MiaoxunRN Debug build requires an embedded main.jsbundle.")
    }
    return bundleURL
#else
    guard let bundleURL = Bundle.main.url(forResource: "main", withExtension: "jsbundle") else {
      fatalError("MiaoxunRN Release build requires an embedded main.jsbundle.")
    }
    return bundleURL
#endif
  }
}
