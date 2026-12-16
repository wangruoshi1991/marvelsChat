import UIKit
import XCTest
@testable import MiaoxunRN

private final class AvatarProtocol: URLProtocol {
  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

  override func startLoading() {
    let url = request.url!
    let authorized = request.value(forHTTPHeaderField: "Authorization") == "Bearer test-account-a"
    let response = HTTPURLResponse(url: url, statusCode: authorized ? 200 : 403,
                                   httpVersion: nil, headerFields: ["Content-Type": "image/webp"])!
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    // A 512 x 512 solid-color lossless WebP.
    let image = Data(base64Encoded: "UklGRi4AAABXRUJQVlA4TCIAAAAv/8F/AAfQy463qP8BgUCyv/cMRfQ/4z//+c9//vOf//wf")!
    client?.urlProtocol(self, didLoad: image)
    client?.urlProtocolDidFinishLoading(self)
  }

  override func stopLoading() {}
}

@MainActor
final class ThreadListTests: XCTestCase {
  private func row(_ id: String, title: String = "原会话", unread: Int = 0,
                   pinned: Bool = false, managed: Bool = true, avatarUrl: String? = nil) -> ThreadListRow {
    ThreadListRow(stableId: id, title: title, accessibilityTitle: title + "完整标题",
                  preview: "预览", unread: unread, manualUnread: false,
                  pinned: pinned, muted: false, mention: false, announcement: false,
                  avatarKey: id, avatarUrl: avatarUrl, avatarText: "讯", avatarColor: nil, avatarForeground: nil,
                  timestamp: "13:22", allowedActions: managed ? ["open", "pin", "unread", "more"] : ["open"])
  }

  private func themeColors(_ appearance: String) throws -> [String: String] {
    let bundle = Bundle(for: ThreadListTests.self)
    let url = try XCTUnwrap(bundle.url(forResource: "semanticColors", withExtension: "json"))
    let colors = try JSONDecoder().decode([String: [String: String]].self, from: Data(contentsOf: url))
    var theme = try XCTUnwrap(colors[appearance])
    theme["scheme"] = "xunV3"
    return theme
  }

  private func snapshot(_ version: Int, _ rows: [ThreadListRow], active: Bool = true,
                        appearance: String = "light") throws -> ThreadListSnapshot {
    let data = try JSONEncoder().encode(themeColors(appearance))
    let theme = try JSONDecoder().decode(ThreadListTheme.self, from: data)
    return ThreadListSnapshot(version: version, rows: rows, active: active, busy: false,
                              reduceMotion: true, language: "zh", theme: theme,
                              rowGap: 0, cardRadius: 7)
  }

  @MainActor
  private final class List {
    let controller: ThreadListViewController
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
    var events: [String] = []
    let collection: UICollectionView

    init(_ snapshot: ThreadListSnapshot, configuration: URLSessionConfiguration = .ephemeral) throws {
      controller = ThreadListViewController(avatarConfiguration: configuration)
      collection = try XCTUnwrap(controller.view as? UICollectionView)
      window.rootViewController = controller
      window.isHidden = false
      controller.onAction = { [weak self] action, id in self?.events.append("\(action):\(id)") }
      controller.apply(snapshot)
      window.layoutIfNeeded()
      collection.layoutIfNeeded()
    }

    func cell(at index: Int = 0) throws -> ThreadCell {
      collection.layoutIfNeeded()
      return try XCTUnwrap(collection.cellForItem(at: IndexPath(item: index, section: 0)) as? ThreadCell)
    }

    func drag(_ translation: CGFloat, speed: CGFloat = 0, cancelled: Bool = false) {
      controller.beginSwipe(id: "a")
      controller.updateSwipe(translation: translation)
      controller.endSwipe(translation: translation, velocityX: speed, cancelled: cancelled)
    }
  }

  private func element(_ id: String, in view: UIView) -> UIView? {
    if view.accessibilityIdentifier == id { return view }
    for child in view.subviews {
      if let result = element(id, in: child) { return result }
    }
    return nil
  }

  func testAppearanceChangeRecolorsVisibleRowsAndCollection() throws {
    let rows = [
      row("a", title: "置顶会话", unread: 7, pinned: true),
      row("b", title: "未读会话", unread: 125),
      row("c", title: "已读会话"),
    ]
    let light = try snapshot(1, rows)
    let dark = try snapshot(2, rows, appearance: "dark")
    XCTAssertNotEqual(light.theme, dark.theme)
    let list = try List(light)
    for (name, state) in [("light", light), ("dark", dark)] {
      if name == "dark" { list.controller.apply(state) }
      let pinned = try list.cell()
      let regular = try list.cell(at: 1)
      XCTAssertEqual(list.collection.backgroundColor, state.theme.surface)
      XCTAssertEqual(pinned.face.backgroundColor, state.theme.accentSoft)
      XCTAssertEqual(regular.face.backgroundColor, state.theme.raisedSurface)
      let labels = regular.face.subviews.compactMap { $0 as? UILabel }
      XCTAssertEqual(labels.first { $0.text == rows[1].title }?.textColor, state.theme.bodyText)
      XCTAssertEqual(labels.first { $0.text == rows[1].preview }?.textColor, state.theme.mutedText)
      XCTAssertEqual(labels.first { $0.text == "99+" }?.backgroundColor, state.theme.danger)
      let image = UIGraphicsImageRenderer(bounds: list.collection.bounds).image { context in
        list.collection.layer.render(in: context.cgContext)
      }
      let attachment = XCTAttachment(image: image)
      attachment.name = "thread-list-\(name)"
      attachment.lifetime = .keepAlways
      add(attachment)
    }
  }

  func testMissingOrInvalidSemanticColorRejectsTheme() throws {
    var colors = try themeColors("light")
    colors["accent"] = nil
    let missing = try JSONEncoder().encode(colors)
    XCTAssertThrowsError(try JSONDecoder().decode(ThreadListTheme.self, from: missing))
    colors["accent"] = "invalid"
    let invalid = try JSONEncoder().encode(colors)
    XCTAssertThrowsError(try JSONDecoder().decode(ThreadListTheme.self, from: invalid))
  }

  func testHorizontalIntentUsesTheOriginalTouchPointAndRejectsVerticalScroll() {
    XCTAssertTrue(ThreadListViewController.horizontalIntent(CGPoint(x: -5, y: 1), closing: false))
    XCTAssertTrue(ThreadListViewController.horizontalIntent(CGPoint(x: -93, y: 40), closing: false))
    XCTAssertFalse(ThreadListViewController.horizontalIntent(CGPoint(x: -8, y: 23), closing: false))
    XCTAssertFalse(ThreadListViewController.horizontalIntent(CGPoint(x: 60, y: 1), closing: false))
    XCTAssertTrue(ThreadListViewController.horizontalIntent(CGPoint(x: 60, y: 1), closing: true))
  }

  func testRowTapRecognizerAndVoiceOverOpenOnceWithoutButtonTracking() throws {
    let list = try List(snapshot(1, [row("a")]))
    let face = try list.cell().face
    XCTAssertEqual(face.gestureRecognizers?.compactMap { $0 as? UITapGestureRecognizer }.count, 1)
    XCTAssertTrue(face.accessibilityActivate())
    XCTAssertEqual(list.events, ["openThread:a"])
  }

  func testShortSlowDragReturnsToRestAndButtonsCannotFire() throws {
    let list = try List(snapshot(1, [row("a")]))
    let cell = try list.cell()
    list.controller.beginSwipe(id: "a")
    list.controller.updateSwipe(translation: -30)
    XCTAssertLessThan(cell.face.transform.tx, 0)
    list.controller.endSwipe(translation: -30, velocityX: -50, cancelled: false)
    XCTAssertEqual(cell.face.transform, .identity)
    let actions = try XCTUnwrap(element("conversation-swipe-actions-a", in: cell))
    XCTAssertFalse(actions.isUserInteractionEnabled)
    XCTAssertTrue(actions.accessibilityElementsHidden)
    for name in ["pin", "unread", "more"] {
      let button = try XCTUnwrap(element("conversation-\(name)-a", in: cell) as? UIButton)
      button.sendActions(for: .touchUpInside)
    }
    XCTAssertTrue(list.events.isEmpty)
  }

  func testRapidReversalAndCancelledSwipeDoNotCommit() throws {
    let list = try List(snapshot(1, [row("a")]))
    list.controller.beginSwipe(id: "a")
    list.controller.updateSwipe(translation: -160)
    list.controller.updateSwipe(translation: -80)
    list.controller.endSwipe(translation: -80, velocityX: 1000, cancelled: false)
    list.drag(-155, speed: -900, cancelled: true)
    XCTAssertEqual(try list.cell().face.transform, .identity)
    XCTAssertTrue(list.events.isEmpty)
  }

  func testRefreshDuringSwipePreservesDragAndAppliesOnlyLatestVersion() throws {
    let list = try List(snapshot(1, [row("a"), row("b")]))
    let cell = try list.cell()
    list.controller.beginSwipe(id: "a")
    list.controller.updateSwipe(translation: -67)
    list.controller.apply(try snapshot(3, [row("b", pinned: true), row("a", title: "更新")]))
    list.controller.apply(try snapshot(2, [row("a", title: "过期")]))
    XCTAssertTrue(try list.cell() === cell)
    XCTAssertEqual(cell.face.transform.tx, -67)
    list.controller.updateSwipe(translation: -98)
    XCTAssertEqual(cell.face.transform.tx, -98)
    list.controller.endSwipe(translation: -98, velocityX: 0, cancelled: false)
    let moved = try list.cell(at: 1)
    XCTAssertEqual(moved.row?.title, "更新")
    XCTAssertEqual(moved.face.transform.tx, -moved.revealWidth)
    XCTAssertEqual(list.events, ["swipeOpened:a"])
  }

  func testNavigationPauseDefersDiffableChangesAndBlocksActions() throws {
    let list = try List(snapshot(1, [row("a")]))
    let original = try list.cell()
    list.controller.pauseUpdates()
    list.controller.apply(try snapshot(2, [row("b"), row("c")]))
    list.collection.layoutIfNeeded()
    XCTAssertEqual(list.collection.numberOfItems(inSection: 0), 1)
    XCTAssertTrue(try list.cell() === original)
    XCTAssertEqual(original.row?.stableId, "a")
    original.face.sendActions(for: .touchUpInside)
    XCTAssertTrue(list.events.isEmpty)
  }

  func testNavigationResumeAppliesDeferredSnapshotAndRestoresInteraction() throws {
    let list = try List(snapshot(1, [row("a")]))
    list.controller.pauseUpdates()
    list.controller.apply(try snapshot(2, [row("b"), row("a")]))
    list.controller.resumeUpdates()
    let current = try list.cell()
    XCTAssertEqual(current.row?.stableId, "b")
    XCTAssertEqual(try list.cell(at: 1).row?.stableId, "a")
    current.face.sendActions(for: .touchUpInside)
    XCTAssertEqual(list.events, ["openThread:b"])
  }

  func testNavigationPauseKeepsOnlyNewestVersionAndResetDiscardsIt() throws {
    let list = try List(snapshot(1, [row("a")]))
    list.controller.pauseUpdates()
    list.controller.apply(try snapshot(2, [row("b")]))
    list.controller.apply(try snapshot(4, [row("c")]))
    list.controller.apply(try snapshot(3, [row("d")]))
    XCTAssertEqual(try list.cell().row?.stableId, "a")
    list.controller.resumeUpdates()
    XCTAssertEqual(try list.cell().row?.stableId, "c")

    list.controller.pauseUpdates()
    list.controller.apply(try snapshot(5, [row("old")]))
    list.controller.reset()
    list.controller.apply(try snapshot(1, [row("new")]))
    XCTAssertEqual(try list.cell().row?.stableId, "new")
    list.controller.resumeUpdates()
    XCTAssertEqual(try list.cell().row?.stableId, "new")
  }

  func testAccountResetClearsCellsAndInvalidatesPendingActionsEvenForSameID() throws {
    let list = try List(snapshot(1, [row("a")]))
    let cell = try list.cell()
    let oldAction = try XCTUnwrap(cell.face.accessibilityCustomActions?.first)
    list.controller.beginSwipe(id: "a")
    list.controller.updateSwipe(translation: -99)
    list.controller.apply(try snapshot(2, [row("a", title: "旧账号刷新")]))
    list.controller.reset()
    XCTAssertNil(cell.row)
    XCTAssertNil(cell.face.accessibilityLabel)
    XCTAssertEqual(list.collection.numberOfSections, 0)
    XCTAssertEqual(list.collection.contentOffset, .zero)
    list.controller.apply(try snapshot(1, [row("a", title: "新账号")]))
    list.controller.endSwipe(translation: -99, velocityX: -750, cancelled: false)
    let current = try list.cell()
    XCTAssertEqual(current.row?.title, "新账号")
    XCTAssertEqual(current.face.transform, .identity)
    XCTAssertEqual(oldAction.actionHandler?(oldAction), false)
    XCTAssertTrue(list.events.isEmpty)
  }

  func testBridgeResetRejectsLateSnapshotsAndKeepsTheNewScope() throws {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
    let owner = UIViewController()
    window.rootViewController = owner
    window.isHidden = false
    let host = ThreadListBridgeModule(frame: window.bounds)
    owner.view.addSubview(host)
    defer {
      host.unbind()
      window.isHidden = true
    }
    let list = try XCTUnwrap(host.subviews.first as? UICollectionView)
    var actions: [String] = []
    let themeJSON = String(decoding: try JSONEncoder().encode(themeColors("light")), as: UTF8.self)
    func send(_ scope: String, _ version: Int, _ title: String) {
      let json = """
      {"active":true,"busy":false,"theme":\(themeJSON),"language":"zh","version":\(version),
       "reduceMotion":true,"rowGap":0,"cardRadius":7,
       "rows":[{"stableId":"same","title":"\(title)","accessibilityTitle":"\(title)",
                "preview":"","unread":0,"manualUnread":false,"pinned":false,"muted":false,
                "mention":false,"announcement":false,"timestamp":"","avatarKey":"","avatarText":"",
                "allowedActions":["open"]}]}
      """
      ThreadListBridgeModule.update(scope: scope, json: json) { event in
        if let source = event["scope"] as? String { actions.append(source) }
      }
      list.layoutIfNeeded()
    }

    XCTAssertTrue(host.bind(scope: "first"))
    send("first", 1, "旧会话")
    let old = try XCTUnwrap(element("conversation-row-same", in: list) as? UIControl)
    host.setNavigationPaused(true)
    send("first", 2, "转场期间")
    XCTAssertEqual(old.accessibilityLabel, "旧会话")
    host.setNavigationPaused(false)
    list.layoutIfNeeded()
    XCTAssertEqual(old.accessibilityLabel, "转场期间")
    host.setNavigationPaused(true)
    send("first", 3, "退出前")
    ThreadListBridgeModule.reset(scope: "first")
    send("first", 4, "迟到的旧会话")
    old.sendActions(for: .touchUpInside)
    XCTAssertTrue(actions.isEmpty)
    XCTAssertEqual(list.numberOfSections, 0)
    XCTAssertNil(old.accessibilityLabel)

    XCTAssertTrue(host.bind(scope: "second"))
    send("second", 1, "新会话")
    ThreadListBridgeModule.reset(scope: "first")
    send("first", 3, "迟到的旧会话")
    let current = try XCTUnwrap(element("conversation-row-same", in: list) as? UIControl)
    XCTAssertEqual(current.accessibilityLabel, "新会话")
    current.sendActions(for: .touchUpInside)
    XCTAssertEqual(actions, ["second"])
  }

  func testReuseRemovesOldTextAndRestoresClosedState() throws {
    let original = row("a", unread: 124)
    let style = try ThreadListStyle(snapshot(1, [original]))
    let cell = ThreadCell(frame: CGRect(x: 0, y: 0, width: 390, height: 79))
    cell.bind(original, style: style, open: true) { _ in XCTFail("stale action") }
    XCTAssertEqual(cell.face.accessibilityLabel, original.accessibilityTitle)
    XCTAssertTrue(cell.face.accessibilityValue?.contains("124") == true)
    XCTAssertEqual((element("conversation-unread-indicator-a", in: cell) as? UILabel)?.text, "99+")
    cell.prepareForReuse()
    XCTAssertNil(cell.face.accessibilityLabel)
    XCTAssertTrue(cell.face.subviews.compactMap { ($0 as? UILabel)?.text }.isEmpty)
    cell.bind(row("b", title: "新会话"), style: style, open: false) { _ in }
    XCTAssertFalse(cell.face.subviews.compactMap { ($0 as? UILabel)?.text }.contains(original.title))
    XCTAssertNil(element("conversation-unread-indicator-a", in: cell))
    XCTAssertEqual(cell.face.transform, .identity)
    XCTAssertEqual(cell.face.accessibilityIdentifier, "conversation-row-b")
  }

  func testOnlyExplicitButtonPressDispatchesAndClosesSwipe() throws {
    let list = try List(snapshot(1, [row("a", unread: 3)]))
    list.drag(-55, speed: -800)
    XCTAssertEqual(list.events, ["swipeOpened:a"])
    let cell = try list.cell()
    let button = try XCTUnwrap(element("conversation-unread-a", in: cell) as? UIButton)
    button.sendActions(for: .touchUpInside)
    button.sendActions(for: .touchUpInside)
    XCTAssertEqual(list.events, ["swipeOpened:a", "swipeClosed:a", "markRead:a"])
    XCTAssertEqual(cell.face.transform, .identity)
  }

  func testSameIDRefreshInvalidatesHeldTogglesAndOldVoiceOverActions() throws {
    for (name, update) in [("pin", row("a", pinned: true)), ("unread", row("a", unread: 2)),
                           ("pin", row("a", managed: false))] {
      let list = try List(snapshot(1, [row("a")]))
      list.drag(-90)
      let cell = try list.cell()
      let oldAction = try XCTUnwrap(cell.face.accessibilityCustomActions?.first)
      let button = try XCTUnwrap(element("conversation-\(name)-a", in: cell) as? UIButton)
      button.sendActions(for: .touchDown)
      list.controller.apply(try snapshot(2, [update]))
      XCTAssertEqual(try list.cell().row, update)
      XCTAssertEqual(oldAction.actionHandler?(oldAction), false)
      button.sendActions(for: .touchUpInside)
      XCTAssertEqual(list.events, update.canSwipe ? ["swipeOpened:a"] : ["swipeOpened:a", "swipeClosed:a"])
      if update.canSwipe {
        button.sendActions(for: .touchDown)
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(list.events.last, name == "pin" ? "pinThread:a" : "markRead:a")
      }
    }
  }

  func testInactiveListDiscardsInFlightGestureAndRejectsTaps() throws {
    let list = try List(snapshot(1, [row("a")]))
    list.controller.beginSwipe(id: "a")
    list.controller.updateSwipe(translation: -90)
    list.controller.apply(try snapshot(2, [row("a")], active: false))
    list.controller.endSwipe(translation: -90, velocityX: 0, cancelled: false)
    let cell = try list.cell()
    cell.face.sendActions(for: .touchUpInside)
    XCTAssertTrue(list.events.isEmpty)
    XCTAssertEqual(cell.face.transform, .identity)
    list.controller.apply(try snapshot(3, [row("a")]))
    cell.face.sendActions(for: .touchUpInside)
    XCTAssertEqual(list.events, ["openThread:a"])
  }

  private func avatarSnapshot(token: String) throws -> ThreadListSnapshot {
    let base = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "MiaoxunAPIBaseURL") as? String)
    let asset = "c222a222-2222-4222-8222-222222222222"
    let path = "/api/agent-avatar-assets/\(asset)/\(String(repeating: "a", count: 64)).webp"
    let url = URL(string: path, relativeTo: URL(string: base))
    var state = try snapshot(1, [row("a", avatarUrl: XCTUnwrap(url?.absoluteString))])
    state.authToken = token
    return state
  }

  private func avatarList(_ state: ThreadListSnapshot) throws -> List {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [AvatarProtocol.self]
    return try List(state, configuration: configuration)
  }

  func testAvatarUsesSnapshotBearerAndDisplaysCircularWebP() async throws {
    let list = try avatarList(avatarSnapshot(token: "test-account-a"))
    let cell = try list.cell()
    await cell.avatarTask?.value
    let picture = try XCTUnwrap(cell.face.subviews.compactMap { $0 as? UIImageView }.first { !$0.isHidden })
    XCTAssertNotNil(picture.image)
    XCTAssertTrue(picture.clipsToBounds)
    XCTAssertEqual(picture.layer.cornerRadius, 22)
    XCTAssertEqual(cell.face.subviews.compactMap { $0 as? UILabel }.first { $0.text == "讯" }?.isHidden, true)
    cell.prepareForReuse()
    XCTAssertNil(picture.image)
  }

  func testAvatarFailureKeepsTheTextAndPalette() async throws {
    let list = try avatarList(avatarSnapshot(token: "test-account-b"))
    let cell = try list.cell()
    await cell.avatarTask?.value
    let label = try XCTUnwrap(cell.face.subviews.compactMap { $0 as? UILabel }.first { $0.text == "讯" })
    XCTAssertFalse(label.isHidden)
    XCTAssertNotNil(label.backgroundColor)
    XCTAssertNil(list.controller.avatars.cachedImage(try XCTUnwrap(cell.row?.avatarUrl)))
  }

  func testResetEvictsCachedAvatarForAnIdenticalURLOnTheNextAccount() async throws {
    let state = try avatarSnapshot(token: "test-account-a")
    let url = try XCTUnwrap(state.rows[0].avatarUrl)
    let list = try avatarList(state)
    let cell = try list.cell()
    await cell.avatarTask?.value
    XCTAssertNotNil(list.controller.avatars.cachedImage(url))
    list.controller.reset()
    XCTAssertNil(list.controller.avatars.cachedImage(url))
    XCTAssertNil(list.controller.avatars.authToken)
    list.controller.apply(try avatarSnapshot(token: "test-account-b"))
    let next = try list.cell()
    await next.avatarTask?.value
    XCTAssertNil(list.controller.avatars.cachedImage(url))
    XCTAssertEqual(next.face.subviews.compactMap { $0 as? UILabel }.first { $0.text == "讯" }?.isHidden, false)
  }

  func testAvatarRequestRejectsForeignOriginAndQueryCredentials() async throws {
    let state = try avatarSnapshot(token: "test-account-a")
    let url = try XCTUnwrap(state.rows[0].avatarUrl)
    let list = try avatarList(state)
    let foreign = "https://other.invalid" + (try XCTUnwrap(URL(string: url)?.path))
    for address in [foreign, url + "?token=unexpected"] {
      let result = await list.controller.avatars.load(address)
      XCTAssertNil(result)
    }
  }

  func testReusingCellCancelsPendingAvatarBeforeItCanReplaceNewText() async throws {
    let state = try avatarSnapshot(token: "test-account-a")
    let list = try avatarList(state)
    let cell = try list.cell()
    let pending = try XCTUnwrap(cell.avatarTask)
    cell.prepareForReuse()
    cell.bind(row("b"), style: ThreadListStyle(state), open: false) { _ in }
    await pending.value
    XCTAssertTrue(pending.isCancelled)
    XCTAssertEqual(cell.row?.stableId, "b")
    XCTAssertTrue(cell.face.subviews.compactMap { $0 as? UIImageView }.allSatisfy { $0.isHidden })
    XCTAssertEqual(cell.face.subviews.compactMap { $0 as? UILabel }.first { $0.text == "讯" }?.isHidden, false)
  }
}
