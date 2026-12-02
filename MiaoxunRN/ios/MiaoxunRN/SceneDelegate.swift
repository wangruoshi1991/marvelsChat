import UIKit

/// Minimal SceneDelegate required by iOS 27 SDK builds.
///
/// iOS 27 changed the UIApplication launch lifecycle so that apps built with
/// the iOS 27 SDK must implement UIWindowSceneDelegate; without it the process
/// exits before RCTReactNativeFactory can attach a window.  This file adds the
/// scene support without changing any RN internals: the factory and delegate
/// are created in AppDelegate (unchanged) and accessed here by reference.
///
/// Nothing in this app uses UISceneSession URLs, Handoff, or state restoration,
/// so none of those delegate methods are forwarded.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else { return }

    // Retrieve the factory from AppDelegate, which owns the RN lifecycle.
    guard
      let appDelegate = UIApplication.shared.delegate as? AppDelegate,
      let factory = appDelegate.reactNativeFactory
    else {
      fatalError("SceneDelegate: ReactNativeFactory not found on AppDelegate.")
    }

    let win = UIWindow(windowScene: windowScene)
    self.window = win
    // Keep AppDelegate.window in sync so any code that reads it still works.
    appDelegate.window = win

    factory.startReactNative(
      withModuleName: "MiaoxunRN",
      in: win,
      launchOptions: nil
    )
  }
}
