import UIKit

struct ThreadListRow: Decodable, Equatable {
  let stableId: String
  let title: String
  let accessibilityTitle: String
  let preview: String
  let unread: Int
  let manualUnread: Bool
  let pinned: Bool
  let muted: Bool
  let mention: Bool
  let announcement: Bool
  let avatarKey: String
  let avatarUrl: String?
  let avatarText: String
  let avatarColor: String?
  let avatarForeground: String?
  let timestamp: String
  let allowedActions: [String]

  var isUnread: Bool { unread > 0 || manualUnread }
  var canSwipe: Bool {
    allowedActions.contains("pin") && allowedActions.contains("unread") && allowedActions.contains("more")
  }

  func hasSameActions(as other: ThreadListRow) -> Bool {
    stableId == other.stableId && pinned == other.pinned && isUnread == other.isUnread &&
      allowedActions == other.allowedActions
  }
}

private extension UIColor {
  convenience init?(threadColor value: String?) {
    guard let value else { return nil }
    if value.count == 7, value.first == "#", let rgb = UInt32(value.dropFirst(), radix: 16) {
      self.init(red: CGFloat(rgb >> 16) / 255, green: CGFloat(rgb >> 8 & 255) / 255,
                blue: CGFloat(rgb & 255) / 255, alpha: 1)
      return
    }
    guard value.hasPrefix("rgba("), value.last == ")" else { return nil }
    let channels = value.dropFirst(5).dropLast().split(separator: ",", omittingEmptySubsequences: false)
    let parts = channels.compactMap {
      Double($0.trimmingCharacters(in: .whitespaces))
    }
    guard channels.count == 4, parts.count == 4,
          parts.prefix(3).allSatisfy({ (0...255).contains($0) }),
          (0...1).contains(parts[3]) else { return nil }
    self.init(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: parts[3])
  }
}

// Decode the string dictionary at the bridge boundary. Missing or invalid
// colors reject the whole snapshot before it can advance the host's version.
@propertyWrapper
struct ThreadColor: Decodable, Equatable {
  let wrappedValue: UIColor

  init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()
    let value = try container.decode(String.self)
    guard let color = UIColor(threadColor: value) else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Invalid thread color")
    }
    wrappedValue = color
  }
}

struct ThreadListTheme: Decodable, Equatable {
  let scheme: String
  @ThreadColor var surface: UIColor
  @ThreadColor var raisedSurface: UIColor
  @ThreadColor var border: UIColor
  @ThreadColor var mutedText: UIColor
  @ThreadColor var bodyText: UIColor
  @ThreadColor var accent: UIColor
  @ThreadColor var accentSoft: UIColor
  @ThreadColor var danger: UIColor
  @ThreadColor var success: UIColor
  @ThreadColor var info: UIColor
  @ThreadColor var scrim: UIColor
}

struct ThreadListStyle: Equatable {
  let xun: Bool
  let english: Bool
  let radius: CGFloat
  let theme: ThreadListTheme

  init(_ snapshot: ThreadListSnapshot) {
    theme = snapshot.theme
    xun = ["xun", "xunV3", "floor"].contains(snapshot.theme.scheme)
    english = snapshot.language == "en"
    radius = snapshot.cardRadius
  }
}

// A full-width UIControl otherwise treats a drag ending within the same row
// as touchUpInside whenever the pan recognizer yields to another gesture.
final class ThreadRowControl: UIControl, UIGestureRecognizerDelegate {
  override init(frame: CGRect) {
    super.init(frame: frame)
    let tap = UITapGestureRecognizer(target: self, action: #selector(activateRow))
    tap.delegate = self
    addGestureRecognizer(tap)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool { false }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    // Mention and announcement buttons have their own targets.
    touch.view === self
  }

  @objc private func activateRow() { sendActions(for: .touchUpInside) }

  override func accessibilityActivate() -> Bool {
    guard isEnabled, isUserInteractionEnabled else { return false }
    activateRow()
    return true
  }
}

final class ThreadCell: UICollectionViewCell {
  private(set) var row: ThreadListRow?
  let face = ThreadRowControl(frame: .zero)
  private let title = UILabel()
  private let preview = UILabel()
  private let avatar = UILabel()
  private let avatarImage = UIImageView()
  private(set) var avatarTask: Task<Void, Never>?
  private let time = UILabel()
  private let badge = UILabel()
  private let divider = UIView()
  private let pinned = UIImageView(image: UIImage(systemName: "pin.fill"))
  private let muted = UIImageView(image: UIImage(systemName: "bell.slash"))
  private let mention = UIButton(type: .system)
  private let announcement = UIButton(type: .system)
  private let actions = UIView()
  private let pin = UIButton(type: .system)
  private let unread = UIButton(type: .system)
  private let more = UIButton(type: .system)
  private var slots: [UIView] = []
  private var xun = false
  private var revealed = false
  private var dragging = false
  private var onAction: ((String) -> Void)?
  private var binding = UUID()
  private var presses: [UIButton: UUID] = [:]
  private lazy var longPress = UILongPressGestureRecognizer(target: self, action: #selector(hold))

  override init(frame: CGRect) {
    super.init(frame: frame)
    contentView.clipsToBounds = true
    contentView.addSubview(actions)
    contentView.addSubview(face)
    [title, preview, time, avatar, avatarImage, badge, muted, pinned, divider, mention, announcement].forEach {
      face.addSubview($0)
    }
    divider.isUserInteractionEnabled = false
    face.isAccessibilityElement = true
    face.accessibilityTraits = .button
    face.addGestureRecognizer(longPress)
    face.addTarget(self, action: #selector(tapFace), for: .touchUpInside)
    mention.addTarget(self, action: #selector(tapMention), for: .touchUpInside)
    announcement.addTarget(self, action: #selector(tapAnnouncement), for: .touchUpInside)
    for button in [pin, unread, more] {
      let slot = UIView()
      slot.clipsToBounds = true
      actions.addSubview(slot)
      slot.addSubview(button)
      slots.append(slot)
      button.addTarget(self, action: #selector(pressAction(_:)), for: .touchDown)
      button.addTarget(self, action: #selector(tapAction(_:)), for: .touchUpInside)
    }
    title.font = .systemFont(ofSize: 15, weight: .semibold)
    preview.font = .systemFont(ofSize: 12)
    avatar.font = .systemFont(ofSize: 19, weight: .semibold)
    avatar.textAlignment = .center
    avatar.layer.cornerRadius = 22
    avatar.clipsToBounds = true
    avatarImage.contentMode = .scaleAspectFill
    avatarImage.layer.cornerRadius = avatar.layer.cornerRadius
    avatarImage.clipsToBounds = true
    avatarImage.isHidden = true
    badge.font = .systemFont(ofSize: 10, weight: .bold)
    badge.textAlignment = .center
    badge.clipsToBounds = true
    for button in [mention, announcement] {
      button.titleLabel?.font = .systemFont(ofSize: 12, weight: .semibold)
      button.titleLabel?.lineBreakMode = .byTruncatingTail
    }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func prepareForReuse() {
    super.prepareForReuse()
    clear()
  }

  private func invalidateActions() {
    binding = UUID()
    longPress.isEnabled = false
    for control in [face, pin, unread, more, mention, announcement] {
      control.cancelTracking(with: nil)
    }
  }

  func clear() {
    clearAvatar()
    row = nil
    onAction = nil
    invalidateActions()
    for control in [face, pin, unread, more, mention, announcement] {
      control.accessibilityIdentifier = nil
    }
    for label in [title, preview, time, avatar, badge] { label.text = nil }
    badge.accessibilityIdentifier = nil
    face.accessibilityLabel = nil
    face.accessibilityValue = nil
    face.accessibilityCustomActions = nil
    actions.accessibilityIdentifier = nil
    contentView.isHidden = true
    for element in [self, face, actions] + slots { element.layer.removeAllAnimations() }
    settle(open: false, animated: false)
  }

  func clearAvatar() {
    avatarTask?.cancel()
    avatarTask = nil
    showAvatar(nil)
  }

  private func showAvatar(_ image: UIImage?) {
    avatarImage.image = image
    avatarImage.isHidden = image == nil
    avatar.isHidden = image != nil
  }

  private func bindAvatar(_ address: String?, loader: ThreadAvatarLoader?) {
    if address == row?.avatarUrl, avatarImage.image != nil || avatarTask != nil { return }
    clearAvatar()
    guard let address, let loader else { return }
    if let image = loader.cachedImage(address) {
      showAvatar(image)
      return
    }
    avatarTask = Task { [weak self] in
      let image = await loader.load(address)
      guard !Task.isCancelled, let self else { return }
      self.avatarTask = nil
      self.showAvatar(image)
    }
  }

  func bind(_ row: ThreadListRow, style: ThreadListStyle, open: Bool,
            avatars: ThreadAvatarLoader? = nil, onAction: @escaping (String) -> Void) {
    if self.row?.stableId != row.stableId {
      clear()
    } else if let previous = self.row, !previous.hasSameActions(as: row) {
      // A live update can reverse a toggle without changing the cell's ID.
      invalidateActions()
    }
    bindAvatar(row.avatarUrl, loader: avatars)
    self.row = row
    self.onAction = onAction
    contentView.isHidden = false
    let id = row.stableId
    let english = style.english
    let theme = style.theme
    xun = style.xun
    contentView.layer.cornerRadius = style.radius
    face.backgroundColor = row.pinned ? theme.accentSoft : theme.raisedSurface
    face.layer.cornerRadius = style.radius
    face.accessibilityIdentifier = "conversation-row-\(id)"
    face.accessibilityLabel = row.accessibilityTitle
    title.text = row.title
    title.textColor = theme.bodyText
    time.text = row.timestamp
    time.font = .systemFont(ofSize: xun ? 12 : 10)
    time.textColor = theme.mutedText
    preview.text = row.preview
    preview.textColor = theme.mutedText
    avatar.text = String(row.avatarText.prefix(1))
    avatar.backgroundColor = UIColor(threadColor: row.avatarColor) ?? theme.accentSoft
    avatar.textColor = UIColor(threadColor: row.avatarForeground) ?? theme.bodyText
    divider.backgroundColor = theme.border
    pinned.isHidden = !row.pinned
    muted.isHidden = !row.muted
    pinned.tintColor = theme.accent
    muted.tintColor = theme.mutedText
    badge.isHidden = !row.isUnread
    badge.accessibilityIdentifier = row.isUnread ? "conversation-unread-indicator-\(id)" : nil
    badge.text = row.unread > 0 ? (row.unread > 99 ? "99+" : String(row.unread)) : nil
    badge.textColor = theme.raisedSurface
    badge.backgroundColor = row.muted ? theme.mutedText : theme.danger

    let mentionText = english ? "Mentioned you" : "有人 @ 我"
    let announcementText = english ? "New announcement" : "群公告更新"
    mention.setTitle(mentionText, for: .normal)
    mention.isHidden = !row.mention
    mention.isUserInteractionEnabled = row.allowedActions.contains("mention")
    mention.accessibilityIdentifier = "conversation-mention-\(id)"
    announcement.setTitle(announcementText, for: .normal)
    announcement.isHidden = !row.allowedActions.contains("announcement")
    announcement.accessibilityIdentifier = "conversation-announcement-\(id)"
    mention.tintColor = theme.info
    announcement.tintColor = theme.info
    let unreadValue = row.unread > 0
      ? (english ? "\(row.unread) unread" : "\(row.unread) 条未读")
      : (english ? "Unread" : "未读")
    face.accessibilityValue = [
      row.pinned ? (english ? "Pinned" : "已置顶") : nil,
      row.isUnread ? unreadValue : nil,
      row.mention ? mentionText : nil,
      row.announcement ? announcementText : nil,
      row.muted ? (english ? "Muted" : "消息免打扰") : nil,
    ].compactMap { $0 }.joined(separator: english ? ", " : "，")
    var customActions: [UIAccessibilityCustomAction] = []
    if row.allowedActions.contains("more") {
      customActions.append(customAction(english ? "Conversation actions" : "会话操作", "moreActions"))
    }
    if row.allowedActions.contains("mention") {
      customActions.append(customAction(mentionText, "openMention"))
    }
    if row.allowedActions.contains("announcement") {
      customActions.append(customAction(announcementText, "openAnnouncement"))
    }
    face.accessibilityCustomActions = customActions
    longPress.isEnabled = row.allowedActions.contains("more")
    actions.accessibilityIdentifier = "conversation-swipe-actions-\(id)"
    actions.backgroundColor = theme.accentSoft
    actions.isHidden = !row.canSwipe
    if row.canSwipe {
      let pinText = row.pinned ? (english ? "Unpin" : "取消置顶") : (english ? "Pin" : "置顶")
      let unreadText = row.isUnread ? (english ? "Mark read" : "标为已读") : (english ? "Mark unread" : "标为未读")
      configure(pin, "pin", pinText, row.pinned ? "pin.slash" : "pin", style)
      configure(unread, "unread", unreadText, row.isUnread ? "envelope.open" : "envelope", style)
      configure(more, "more", english ? "More" : "更多", "ellipsis", style)
    }
    if revealed != open { settle(open: open, animated: false) }
    setNeedsLayout()
  }

  private func configure(_ button: UIButton, _ name: String, _ label: String, _ symbol: String, _ style: ThreadListStyle) {
    guard let row else { return }
    button.accessibilityIdentifier = "conversation-\(name)-\(row.stableId)"
    var config = UIButton.Configuration.plain()
    config.imagePlacement = .top
    config.imagePadding = 4
    config.contentInsets = .zero
    config.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16))
    config.baseForegroundColor = style.theme.bodyText
    config.attributedTitle = AttributedString(label, attributes: AttributeContainer([
      .font: UIFont.systemFont(ofSize: 11, weight: .semibold),
    ]))
    button.configuration = config
  }

  private func customAction(_ name: String, _ action: String) -> UIAccessibilityCustomAction {
    UIAccessibilityCustomAction(name: name) { [weak self, binding] _ in
      guard let self, self.binding == binding, let callback = self.onAction else { return false }
      callback(action)
      return true
    }
  }

  @objc private func tapFace() { onAction?("openThread") }
  @objc private func tapMention() { onAction?("openMention") }
  @objc private func tapAnnouncement() { onAction?("openAnnouncement") }
  @objc private func hold() {
    if longPress.state == .began { onAction?("moreActions") }
  }

  // Keep the old binding through cancelTracking. UIKit can send a cancellation
  // while reconfiguring a pressed button. Only a new press replaces its intent.
  @objc private func pressAction(_ button: UIButton) { presses[button] = binding }

  @objc private func tapAction(_ button: UIButton) {
    // Accessibility may activate a button without a preceding touch-down.
    if let pressed = presses.removeValue(forKey: button), pressed != binding { return }
    guard actions.isUserInteractionEnabled, let row, row.canSwipe else { return }
    if button == pin { onAction?("pinThread") }
    if button == unread { onAction?(row.isUnread ? "markRead" : "markUnread") }
    if button == more { onAction?("moreActions") }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    face.bounds = contentView.bounds
    face.center = CGPoint(x: bounds.midX, y: bounds.midY)
    let left: CGFloat = xun ? 74 : 69
    let right = bounds.width - 14
    let top: CGFloat = xun ? 17 : 16
    let second = top + 27
    avatar.frame = CGRect(x: 14, y: top, width: 44, height: 44)
    avatarImage.frame = avatar.frame
    divider.frame = CGRect(x: left, y: bounds.height - 1, width: max(0, right - left), height: 1)
    time.sizeToFit()
    let timeWidth = min(time.bounds.width, bounds.width * 0.34)
    time.frame = CGRect(x: right - timeWidth, y: top, width: timeWidth, height: 20)
    var trailing = time.frame.minX - 6
    for icon in [pinned, muted] where !icon.isHidden {
      icon.frame = CGRect(x: trailing - 13, y: top + 3, width: 13, height: 13)
      trailing -= 18
    }
    title.frame = CGRect(x: left, y: top, width: max(0, trailing - left), height: 20)
    var end = right
    if !badge.isHidden {
      let dot = badge.text == nil
      let height: CGFloat = dot ? 8 : 17
      let width: CGFloat = dot ? 8 : max(xun ? 24 : 18, badge.intrinsicContentSize.width + 10)
      badge.layer.cornerRadius = height / 2
      badge.frame = CGRect(x: right - width, y: second + (17 - height) / 2, width: width, height: height)
      end = badge.frame.minX - 5
    }
    var start = left
    let flags = [mention, announcement].filter { !$0.isHidden }
    for flag in flags {
      let limit = max(0, (end - left) / CGFloat(flags.count) - 6)
      let width = min(limit, flag.intrinsicContentSize.width)
      flag.frame = CGRect(x: start, y: second - 9, width: width, height: 35)
      start = flag.frame.maxX + 6
    }
    preview.frame = CGRect(x: start, y: second, width: max(0, end - start), height: 17)
    actions.frame = CGRect(x: bounds.width - revealWidth, y: 0, width: revealWidth, height: bounds.height)
    if !dragging { position(revealed ? revealWidth : 0) }
  }

  private var buttonWidth: CGFloat { min(76, max(58, floor(bounds.width * 0.2))) }
  var revealWidth: CGFloat { buttonWidth * CGFloat(slots.count) }

  // Each slot clips the same fraction of its button throughout the drag.
  private func position(_ amount: CGFloat) {
    face.transform = CGAffineTransform(translationX: -amount, y: 0)
    let slotWidth = amount / CGFloat(slots.count)
    for (index, slot) in slots.enumerated() {
      let x = revealWidth - amount + CGFloat(index) * slotWidth
      slot.frame = CGRect(x: x, y: 0, width: slotWidth, height: bounds.height)
      slot.subviews.first?.frame = CGRect(x: (slotWidth - buttonWidth) / 2, y: 0,
                                         width: buttonWidth, height: bounds.height)
    }
  }

  func drag(to amount: CGFloat) {
    dragging = true
    actions.isUserInteractionEnabled = false
    actions.accessibilityElementsHidden = true
    position(max(0, min(revealWidth, amount)))
  }

  func settle(open: Bool, animated: Bool) {
    dragging = false
    revealed = open
    actions.isUserInteractionEnabled = open
    actions.accessibilityElementsHidden = !open
    let changes = { self.position(open ? self.revealWidth : 0) }
    if animated {
      UIView.animate(withDuration: 0.22, delay: 0, options: [.beginFromCurrentState, .curveEaseOut, .allowUserInteraction],
                     animations: changes)
    } else {
      UIView.performWithoutAnimation(changes)
    }
  }
}
