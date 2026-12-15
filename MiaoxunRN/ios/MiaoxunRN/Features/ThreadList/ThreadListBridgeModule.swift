import UIKit

/// Fabric owns the lifetime of each host. Only a mounted instance can receive a snapshot.
@objc(MiaoxunThreadListHost)
final class ThreadListBridgeModule: UIView {
  private static let hosts = NSMapTable<NSString, ThreadListBridgeModule>.strongToWeakObjects()
  private let controller = ThreadListViewController()
  private var scope: String?
  private var version = 0
  private var requestId = 0
  private var emit: ((NSDictionary) -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    controller.view.frame = bounds
    controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(controller.view)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    var parent: UIResponder? = window == nil ? nil : next
    while let current = parent, !(current is UIViewController) {
      parent = current.next
    }
    let owner = parent as? UIViewController
    guard controller.parent !== owner else { return }
    if controller.parent != nil {
      controller.willMove(toParent: nil)
      controller.removeFromParent()
    }
    if let owner {
      owner.addChild(controller)
      controller.didMove(toParent: owner)
    }
  }

  @objc(bindScope:)
  func bind(scope: String) -> Bool {
    guard self.scope != scope else { return false }
    unbind()
    guard !scope.isEmpty else { return false }
    Self.hosts.object(forKey: scope as NSString)?.unbind()
    self.scope = scope
    Self.hosts.setObject(self, forKey: scope as NSString)
    controller.onAction = { [weak self] action, id in
      self?.send(action, id: id, for: scope)
    }
    controller.onScroll = { [weak self] offset in
      self?.send(offset <= 0 ? "atTop" : "awayFromTop", id: "", for: scope)
    }
    return true
  }

  @objc func unbind() {
    guard let scope else { return }
    Self.hosts.removeObject(forKey: scope as NSString)
    self.scope = nil
    emit = nil
    version = 0
    controller.onAction = nil
    controller.onScroll = nil
    controller.reset()
  }

  private func send(_ action: String, id: String, for instance: String) {
    guard scope == instance, version > 0, window != nil, let emit else { return }
    requestId += 1
    emit(["scope": instance, "version": version, "requestId": requestId, "id": id, "action": action])
  }

  @objc(updateScope:json:emit:)
  static func update(scope: String, json: String, emit: @escaping (NSDictionary) -> Void) {
    guard let host = hosts.object(forKey: scope as NSString) else { return }
    guard let snapshot = try? JSONDecoder().decode(ThreadListSnapshot.self, from: Data(json.utf8)),
          snapshot.version > 0,
          Set(snapshot.rows.map(\.stableId)).count == snapshot.rows.count else {
      host.unbind()
      assertionFailure("Invalid thread list snapshot")
      return
    }
    guard snapshot.version > host.version else { return }
    host.version = snapshot.version
    host.emit = emit
    host.controller.apply(snapshot)
  }

  @objc(resetScope:)
  static func reset(scope: String) {
    hosts.object(forKey: scope as NSString)?.unbind()
  }

  @objc(focusScope:identifier:)
  static func focus(scope: String, id: String) {
    hosts.object(forKey: scope as NSString)?.controller.focus(id)
  }
}
