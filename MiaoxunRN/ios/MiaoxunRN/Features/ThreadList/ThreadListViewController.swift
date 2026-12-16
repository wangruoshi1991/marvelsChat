import UIKit

struct ThreadListSnapshot: Decodable {
  let version: Int
  let rows: [ThreadListRow]
  let active: Bool
  let busy: Bool
  let reduceMotion: Bool
  let language: String
  let theme: ThreadListTheme
  let rowGap: Double
  let cardRadius: Double
  var authToken: String?
}

private final class ThreadCollectionView: UICollectionView {
  override func touchesShouldCancel(in view: UIView) -> Bool {
    view is UIControl || super.touchesShouldCancel(in: view)
  }
}

final class ThreadListViewController: UIViewController, UICollectionViewDelegate, UIGestureRecognizerDelegate {
  var onAction: ((String, String) -> Void)?
  var onScroll: ((CGFloat) -> Void)?

  private let layout = UICollectionViewFlowLayout()
  private lazy var collectionView = ThreadCollectionView(frame: .zero, collectionViewLayout: layout)
  private lazy var swipe = UIPanGestureRecognizer(target: self, action: #selector(handleSwipe(_:)))
  private var dataSource: UICollectionViewDiffableDataSource<Int, String>!
  private let boundCells = NSHashTable<ThreadCell>.weakObjects()
  private var rows: [String: ThreadListRow] = [:]
  private var style: ThreadListStyle?
  private var version = -1
  private var atTop = true
  private var animated = false
  private var openID: String?
  private var draggingID: String?
  private var touchOrigin: (id: String, point: CGPoint)?
  private var pending: ThreadListSnapshot?
  private var updatesPaused = false
  private var interactionEnabled = false
  let avatars: ThreadAvatarLoader

  init(avatarConfiguration: URLSessionConfiguration = .ephemeral) {
    avatars = ThreadAvatarLoader(configuration: avatarConfiguration)
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func loadView() {
    view = collectionView
    collectionView.backgroundColor = nil
    collectionView.alwaysBounceVertical = true
    collectionView.contentInsetAdjustmentBehavior = .never
    collectionView.contentInset.bottom = 90
    collectionView.showsVerticalScrollIndicator = false
    collectionView.allowsSelection = false
    collectionView.delegate = self
    collectionView.register(ThreadCell.self, forCellWithReuseIdentifier: "ThreadCell")
    swipe.maximumNumberOfTouches = 1
    swipe.delegate = self
    collectionView.addGestureRecognizer(swipe)
    collectionView.panGestureRecognizer.require(toFail: swipe)
    dataSource = UICollectionViewDiffableDataSource(collectionView: collectionView) {
      [weak self] view, indexPath, id in
      let cell = view.dequeueReusableCell(withReuseIdentifier: "ThreadCell", for: indexPath) as! ThreadCell
      guard let self, let row = self.rows[id], let style = self.style else {
        cell.clear()
        return cell
      }
      self.boundCells.add(cell)
      cell.bind(row, style: style, open: self.openID == id, avatars: self.avatars) { [weak self] action in
        guard self?.rows[id]?.hasSameActions(as: row) == true else { return }
        self?.dispatch(action, id: id)
      }
      return cell
    }
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    sizeRows()
  }

  private func sizeRows() {
    let inset: CGFloat = style?.xun == true ? 0 : 4
    let width = collectionView.bounds.width - inset * 2
    guard width > 0 else { return }
    let size = CGSize(width: width, height: style?.xun == true ? 79 : 76)
    if layout.itemSize != size {
      layout.sectionInset = UIEdgeInsets(top: 0, left: inset, bottom: 0, right: inset)
      layout.itemSize = size
    }
  }

  func pauseUpdates() {
    guard !updatesPaused else { return }
    updatesPaused = true
    guard isViewLoaded else { return }
    touchOrigin = nil
    if let id = draggingID {
      draggingID = nil
      cell(id)?.settle(open: false, animated: false)
    }
    swipe.isEnabled = false
    collectionView.isUserInteractionEnabled = false
    closeActions()
  }

  func resumeUpdates() {
    guard updatesPaused else { return }
    updatesPaused = false
    if let latest = pending {
      pending = nil
      apply(latest)
    } else if isViewLoaded {
      swipe.isEnabled = interactionEnabled
      collectionView.isUserInteractionEnabled = interactionEnabled
    }
  }

  func apply(_ snapshot: ThreadListSnapshot) {
    guard snapshot.version > (pending?.version ?? version) else { return }
    let ids = snapshot.rows.map(\.stableId)
    guard Set(ids).count == ids.count else { return }
    if updatesPaused {
      pending = snapshot
      return
    }
    loadViewIfNeeded()
    let enabled = snapshot.active && !snapshot.busy
    // Keep the original cell under the finger even if a refresh reorders the list.
    // Revocation and account reset always take priority over the gesture.
    if let id = draggingID {
      if enabled && snapshot.rows.contains(where: { $0.stableId == id && $0.canSwipe }) {
        pending = snapshot
        return
      }
      pending = nil
      draggingID = nil
      cell(id)?.settle(open: false, animated: false)
      swipe.isEnabled = false
    }

    version = snapshot.version
    interactionEnabled = enabled
    animated = snapshot.active && !snapshot.reduceMotion && !UIAccessibility.isReduceMotionEnabled
    swipe.isEnabled = enabled
    collectionView.isUserInteractionEnabled = enabled
    let credentialsChanged = avatars.authToken != snapshot.authToken
    if credentialsChanged {
      for cell in boundCells.allObjects { cell.clearAvatar() }
      avatars.setToken(snapshot.authToken)
    }
    let newStyle = ThreadListStyle(snapshot)
    let styleChanged = style != newStyle
    if styleChanged { collectionView.backgroundColor = snapshot.theme.surface }
    let changed = snapshot.rows.filter {
      guard let previous = rows[$0.stableId] else { return false }
      return styleChanged || previous != $0 || (credentialsChanged && $0.avatarUrl != nil)
    }
    let pinChanged = changed.contains { rows[$0.stableId]?.pinned != $0.pinned }
    style = newStyle
    rows = Dictionary(uniqueKeysWithValues: snapshot.rows.map { ($0.stableId, $0) })
    if let id = openID, !enabled || rows[id]?.canSwipe != true {
      closeActions()
    }
    sizeRows()
    if layout.minimumLineSpacing != snapshot.rowGap { layout.minimumLineSpacing = snapshot.rowGap }
    // Returning with only a focus change needs no collection view transaction.
    if !styleChanged && changed.isEmpty && dataSource.snapshot().itemIdentifiers == ids { return }
    var next = NSDiffableDataSourceSnapshot<Int, String>()
    next.appendSections([0])
    next.appendItems(ids)
    next.reconfigureItems(changed.map(\.stableId))
    dataSource.apply(next, animatingDifferences: animated && pinChanged)
  }

  func reset() {
    avatars.setToken(nil)
    updatesPaused = false
    interactionEnabled = false
    pending = nil
    touchOrigin = nil
    draggingID = nil
    openID = nil
    version = -1
    style = nil
    rows.removeAll()
    guard isViewLoaded else { return }
    collectionView.backgroundColor = nil
    swipe.isEnabled = false
    collectionView.isUserInteractionEnabled = false
    // Diffable may still have moving cells and prefetched offscreen cells.
    // Invalidate all bindings before allowing any new account to reuse them.
    for cell in boundCells.allObjects { cell.clear() }
    collectionView.layer.removeAllAnimations()
    dataSource.applySnapshotUsingReloadData(NSDiffableDataSourceSnapshot<Int, String>())
    atTop = true
    collectionView.contentOffset = .zero
  }

  func focus(_ id: String) {
    guard let cell = cell(id) else { return }
    UIAccessibility.post(notification: .layoutChanged, argument: cell.face)
  }

  private func cell(_ id: String) -> ThreadCell? {
    guard let path = dataSource?.indexPath(for: id),
          let cell = collectionView.cellForItem(at: path) as? ThreadCell,
          cell.row?.stableId == id else { return nil }
    return cell
  }

  private func dispatch(_ action: String, id: String) {
    guard collectionView.isUserInteractionEnabled, draggingID == nil, let row = rows[id] else { return }
    let allowed = row.allowedActions
    switch action {
    case "openThread", "openMention", "openAnnouncement":
      if openID == id {
        closeActions()
        return
      }
      if action == "openThread" && !allowed.contains("open") { return }
      if action == "openMention" && !allowed.contains("mention") { return }
      if action == "openAnnouncement" && !allowed.contains("announcement") { return }
    case "moreActions":
      guard allowed.contains("more") else { return }
    case "pinThread":
      guard openID == id, allowed.contains("pin") else { return }
    case "markRead", "markUnread":
      guard openID == id, allowed.contains("unread"), row.isUnread == (action == "markRead") else { return }
    default: return
    }
    closeActions()
    onAction?(action, id)
  }

  private func closeActions() {
    guard let id = openID else { return }
    openID = nil
    cell(id)?.settle(open: false, animated: animated)
    onAction?("swipeClosed", id)
  }

  func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
    closeActions()
  }

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    let top = scrollView.contentOffset.y <= 0
    guard top != atTop, version >= 0 else { return }
    atTop = top
    onScroll?(scrollView.contentOffset.y)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    touchOrigin = nil
    guard gestureRecognizer === swipe,
          let path = collectionView.indexPathForItem(at: touch.location(in: collectionView)),
          let id = dataSource.itemIdentifier(for: path), rows[id]?.canSwipe == true else { return false }
    touchOrigin = (id, touch.location(in: nil))
    return true
  }

  private func displacement(from origin: CGPoint) -> CGPoint {
    let position = swipe.location(in: nil)
    return CGPoint(x: position.x - origin.x, y: position.y - origin.y)
  }

  static func horizontalIntent(_ delta: CGPoint, closing: Bool) -> Bool {
    let travel = closing ? delta.x : -delta.x
    return travel > 0 && travel >= abs(delta.y) * 1.5
  }

  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === swipe, !collectionView.isDecelerating,
          let origin = touchOrigin, rows[origin.id]?.canSwipe == true else { return false }
    // UIKit has already crossed its pan threshold. Its translation can still be
    // near zero here. Decide direction from the actual touch-down position.
    return Self.horizontalIntent(displacement(from: origin.point), closing: openID == origin.id)
  }

  @objc private func handleSwipe(_ gesture: UIPanGestureRecognizer) {
    guard let origin = touchOrigin else { return }
    let delta = displacement(from: origin.point)
    switch gesture.state {
    case .began:
      beginSwipe(id: origin.id)
      updateSwipe(translation: delta.x)
    case .changed:
      updateSwipe(translation: delta.x)
    case .ended, .cancelled, .failed:
      touchOrigin = nil
      endSwipe(translation: delta.x, velocityX: gesture.velocity(in: collectionView).x,
               cancelled: gesture.state != .ended || abs(delta.x) < abs(delta.y) * 1.5)
    default: break
    }
  }

  func beginSwipe(id: String) {
    guard collectionView.isUserInteractionEnabled, rows[id]?.canSwipe == true,
          draggingID == nil, cell(id) != nil else { return }
    if openID != id { closeActions() }
    draggingID = id
  }

  func updateSwipe(translation: CGFloat) {
    guard let id = draggingID, let cell = cell(id) else { return }
    let distance = abs(translation)
    let travel = min(distance, max(0, distance - 8) * 1.5)
    let initial: CGFloat = openID == id ? cell.revealWidth : 0
    cell.drag(to: initial + (translation > 0 ? -travel : travel))
  }

  func endSwipe(translation: CGFloat, velocityX: CGFloat, cancelled: Bool) {
    guard let id = draggingID else { return }
    draggingID = nil
    let closing = openID == id
    let travel = closing ? translation : -translation
    let speed = closing ? velocityX : -velocityX
    // A fling can only reveal the controls. Even a full-width drag never
    // invokes an action, and a reversed fling cancels the pending change.
    let commit = !cancelled && speed > -600 && (travel >= 64 || (travel >= 46 && speed >= 600))
    if commit {
      openID = closing ? nil : id
      onAction?(closing ? "swipeClosed" : "swipeOpened", id)
    }
    cell(id)?.settle(open: openID == id, animated: animated)
    if let latest = pending {
      pending = nil
      apply(latest)
    }
  }
}
