import AVFoundation
import ImageIO
import React
import UIKit

@objc(MiaoxunChatCameraModule)
final class MiaoxunChatCameraModule: NSObject {
  private var capturing = false
  private let files = DispatchQueue(label: "com.miaoxun.chat-camera.files")
  private let directory = FileManager.default.temporaryDirectory
    .appendingPathComponent("MiaoxunChatCamera", isDirectory: true)

  override init() {
    super.init()
    // Accepted captures are chat drafts scoped to this app process.
    let directory = self.directory
    files.async {
      do {
        if FileManager.default.fileExists(atPath: directory.path) {
          try FileManager.default.removeItem(at: directory)
        }
      } catch {
        NSLog("Miaoxun chat camera temporary cleanup failed")
      }
    }
  }

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(takePhoto:sendImmediately:resolver:rejecter:)
  func takePhoto(
    _ language: String,
    sendImmediately: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      let chinese = language == "zh"
      let unavailable = chinese ? "当前设备无法使用相机。" : "The camera is unavailable."
      let denied = chinese
        ? "请在系统设置中允许妙讯访问相机后重试。"
        : "Allow Miaoxun to access the camera in Settings, then try again."
      guard !self.capturing else {
        reject("camera_busy", chinese ? "相机已打开。" : "The camera is already open.", nil)
        return
      }
      guard AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil else {
        reject("camera_unavailable", unavailable, nil)
        return
      }

      self.capturing = true
      let present = {
        guard
          UIApplication.shared.applicationState != .background,
          let presenter = RCTPresentedViewController(),
          presenter.viewIfLoaded?.window != nil,
          !presenter.isBeingDismissed
        else {
          self.capturing = false
          reject("camera_unavailable", unavailable, nil)
          return
        }
        let controller = ChatCameraViewController(
          chinese: chinese,
          sendImmediately: sendImmediately,
          store: self.store
        ) { result in
          self.capturing = false
          switch result {
          case .success(let asset): resolve(asset)
          case .failure(let error): reject("camera_failed", error.localizedDescription, error)
          }
        }
        presenter.present(controller, animated: true)
      }
      let rejectPermission = {
        self.capturing = false
        reject("camera_denied", denied, nil)
      }

      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .authorized: present()
      case .notDetermined:
        AVCaptureDevice.requestAccess(for: .video) { granted in
          DispatchQueue.main.async { granted ? present() : rejectPermission() }
        }
      case .denied, .restricted: rejectPermission()
      @unknown default:
        self.capturing = false
        reject("camera_unavailable", unavailable, nil)
      }
    }
  }

  @objc(releasePhoto:resolver:rejecter:)
  func releasePhoto(
    _ key: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let id = UUID(uuidString: key) else {
      reject("camera_file_invalid", "无效的拍摄文件。", nil)
      return
    }
    files.async {
      do {
        let url = self.fileURL(id)
        if FileManager.default.fileExists(atPath: url.path) {
          try FileManager.default.removeItem(at: url)
        }
        resolve(nil)
      } catch {
        reject("camera_file_cleanup_failed", "无法清理临时拍摄文件。", error)
      }
    }
  }

  private func fileURL(_ id: UUID) -> URL {
    directory.appendingPathComponent(id.uuidString.lowercased() + ".jpg")
  }

  private func store(_ image: UIImage, completion: @escaping (Result<[String: Any], Error>) -> Void) {
    files.async {
      do {
        guard let jpeg = image.jpegData(compressionQuality: 0.9),
              !jpeg.isEmpty, jpeg.count <= 8 * 1024 * 1024 else {
          throw CocoaError(.fileWriteInapplicableStringEncoding)
        }
        let id = UUID()
        let url = self.fileURL(id)
        try FileManager.default.createDirectory(at: self.directory, withIntermediateDirectories: true)
        try jpeg.write(to: url, options: [.atomic, .completeFileProtection])
        let asset: [String: Any] = [
          "uri": url.absoluteString,
          "fileName": url.lastPathComponent,
          "type": "image/jpeg",
          "fileSize": jpeg.count,
          "width": Int(image.size.width),
          "height": Int(image.size.height),
          "chatCameraKey": id.uuidString.lowercased(),
        ]
        completion(.success(asset))
      } catch {
        completion(.failure(error))
      }
    }
  }
}

private final class ChatCameraViewController: UIViewController, AVCapturePhotoCaptureDelegate {
  private let chinese: Bool
  private let sendImmediately: Bool
  private let store: (UIImage, @escaping (Result<[String: Any], Error>) -> Void) -> Void
  private let complete: (Result<[String: Any]?, Error>) -> Void
  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "com.miaoxun.chat-camera.session", qos: .userInitiated)
  private let output = AVCapturePhotoOutput()
  private var cameraInput: AVCaptureDeviceInput?
  private let stage = UIView()
  private let photoView = UIImageView()
  private lazy var preview = AVCaptureVideoPreviewLayer(session: session)
  private let closeButton = UIButton(type: .system)
  private let shutterButton = UIButton(type: .system)
  private let flipButton = UIButton(type: .system)
  private let retakeButton = UIButton(type: .system)
  private let sendButton = UIButton(type: .system)
  private let spinner = UIActivityIndicatorView(style: .medium)
  private var inputPosition: AVCaptureDevice.Position = .back
  private var busy = true
  private var hasAppeared = false
  private var finished = false

  init(
    chinese: Bool,
    sendImmediately: Bool,
    store: @escaping (UIImage, @escaping (Result<[String: Any], Error>) -> Void) -> Void,
    complete: @escaping (Result<[String: Any]?, Error>) -> Void
  ) {
    self.chinese = chinese
    self.sendImmediately = sendImmediately
    self.store = store
    self.complete = complete
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .fullScreen
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    view.accessibilityViewIsModal = true
    configureInterface()
    let notifications = NotificationCenter.default
    notifications.addObserver(self, selector: #selector(interrupted), name: AVCaptureSession.wasInterruptedNotification, object: session)
    notifications.addObserver(self, selector: #selector(interrupted), name: AVCaptureSession.runtimeErrorNotification, object: session)
    notifications.addObserver(self, selector: #selector(suspended), name: UIApplication.didEnterBackgroundNotification, object: nil)
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !hasAppeared else { return }
    hasAppeared = true
    startPreview(position: .back)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    preview.frame = stage.bounds
    if !busy, let connection = preview.connection {
      orient(connection, as: captureOrientation, mirrored: inputPosition == .front)
    }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    guard !finished else { return }
    finished = true
    stopSession()
    complete(.success(nil))
  }

  private var captureOrientation: UIInterfaceOrientation {
    view.window?.windowScene?.interfaceOrientation ?? .portrait
  }

  private func orient(_ connection: AVCaptureConnection, as orientation: UIInterfaceOrientation, mirrored: Bool) {
    if #available(iOS 17.0, *) {
      let angle: CGFloat
      switch orientation {
      case .landscapeLeft: angle = 0
      case .landscapeRight: angle = 180
      case .portraitUpsideDown: angle = 270
      default: angle = 90
      }
      if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
    } else if connection.isVideoOrientationSupported {
      connection.videoOrientation = AVCaptureVideoOrientation(rawValue: orientation.rawValue) ?? .portrait
    }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = mirrored
    }
  }

  private func startPreview(position: AVCaptureDevice.Position) {
    busy = true
    updateControls()
    sessionQueue.async {
      let available = self.configureSession(position: position)
      if available && !self.session.isRunning { self.session.startRunning() }
      let running = self.session.isRunning
      DispatchQueue.main.async {
        guard !self.finished else { return }
        guard running, available else {
          self.fail("无法启动相机，请重试。", "Could not start the camera. Try again.")
          return
        }
        self.inputPosition = position
        self.busy = false
        self.view.setNeedsLayout()
        self.updateControls()
      }
    }
  }

  // Camera inputs and session start/stop belong to sessionQueue.
  private func configureSession(position: AVCaptureDevice.Position) -> Bool {
    if cameraInput?.device.position == position { return true }
    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
          let input = try? AVCaptureDeviceInput(device: device) else { return false }
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    session.sessionPreset = .photo
    if let previous = cameraInput { session.removeInput(previous) }
    guard session.canAddInput(input) else { return false }
    session.addInput(input)
    cameraInput = input
    if !session.outputs.contains(output) {
      guard session.canAddOutput(output) else { return false }
      session.addOutput(output)
    }
    return true
  }

  private func stopSession() {
    sessionQueue.async {
      if self.session.isRunning { self.session.stopRunning() }
    }
  }

  @objc private func takePhoto() {
    guard !busy, !finished, photoView.image == nil else { return }
    busy = true
    updateControls()
    let orientation = captureOrientation
    let mirrored = inputPosition == .front
    sessionQueue.async {
      guard self.session.isRunning, let connection = self.output.connection(with: .video) else {
        DispatchQueue.main.async { self.reportInterruption() }
        return
      }
      self.orient(connection, as: orientation, mirrored: mirrored)
      self.output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
    }
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    let image: CGImage?
    if error == nil, let data = photo.fileDataRepresentation(),
       let source = CGImageSourceCreateWithData(data as CFData, nil) {
      image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 2560,
      ] as CFDictionary)
    } else {
      image = nil
    }
    DispatchQueue.main.async {
      guard !self.finished else { return }
      guard let image else {
        self.fail("无法处理拍摄的照片，请重试。", "Could not process the photo. Try again.")
        return
      }
      self.photoView.image = UIImage(cgImage: image)
      self.stopSession()
      self.busy = false
      self.updateControls()
      UIAccessibility.post(notification: .layoutChanged, argument: self.retakeButton)
    }
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
    error: Error?
  ) {
    guard error != nil else { return }
    DispatchQueue.main.async { self.reportInterruption() }
  }

  @objc private func flip() {
    guard !busy, !finished, photoView.image == nil else { return }
    startPreview(position: inputPosition == .back ? .front : .back)
  }

  @objc private func retake() {
    guard !busy, !finished, photoView.image != nil else { return }
    photoView.image = nil
    startPreview(position: inputPosition)
    UIAccessibility.post(notification: .layoutChanged, argument: shutterButton)
  }

  @objc private func send() {
    guard !busy, !finished, let image = photoView.image else { return }
    busy = true
    updateControls()
    store(image) { result in
      DispatchQueue.main.async {
        guard !self.finished else {
          if case .success(let asset) = result, let uri = asset["uri"] as? String, let url = URL(string: uri) {
            DispatchQueue.global(qos: .utility).async {
              do { try FileManager.default.removeItem(at: url) }
              catch { NSLog("Miaoxun rejected capture cleanup failed") }
            }
          }
          return
        }
        switch result {
        case .success(let asset): self.finish(.success(asset))
        case .failure: self.fail("无法保存照片，请重试。", "Could not prepare the photo. Try again.")
        }
      }
    }
  }

  @objc private func cancel() { finish(.success(nil)) }

  override func accessibilityPerformEscape() -> Bool {
    cancel()
    return true
  }

  @objc private func interrupted(_ notification: Notification) {
    DispatchQueue.main.async { self.reportInterruption() }
  }

  private func reportInterruption() {
    guard !finished, photoView.image == nil else { return }
    fail("相机已中断，请重新打开。", "The camera was interrupted. Open it again.")
  }

  @objc private func suspended(_ notification: Notification) { cancel() }

  private func fail(_ zh: String, _ en: String) {
    finish(.failure(NSError(
      domain: "MiaoxunChatCamera",
      code: 1,
      userInfo: [NSLocalizedDescriptionKey: chinese ? zh : en]
    )))
  }

  private func finish(_ result: Result<[String: Any]?, Error>) {
    guard !finished else { return }
    finished = true
    stopSession()
    dismiss(animated: true) { self.complete(result) }
  }

  private func configureInterface() {
    stage.translatesAutoresizingMaskIntoConstraints = false
    preview.videoGravity = .resizeAspect
    stage.layer.addSublayer(preview)
    photoView.contentMode = .scaleAspectFit
    photoView.translatesAutoresizingMaskIntoConstraints = false
    photoView.isAccessibilityElement = true
    photoView.accessibilityLabel = chinese ? "拍摄的照片" : "Captured photo"
    stage.addSubview(photoView)
    view.addSubview(stage)

    configure(closeButton, chinese ? "关闭" : "Close", icon: "xmark", action: #selector(cancel))
    configure(shutterButton, chinese ? "拍照" : "Take photo", icon: "circle.inset.filled", action: #selector(takePhoto))
    configure(flipButton, chinese ? "切换摄像头" : "Switch camera", icon: "camera.rotate", action: #selector(flip))
    configure(retakeButton, chinese ? "重拍" : "Retake", icon: "arrow.uturn.backward", action: #selector(retake))
    let acceptLabel = sendImmediately
      ? (chinese ? "发送照片" : "Send photo")
      : (chinese ? "使用照片" : "Use photo")
    configure(sendButton, acceptLabel, icon: "checkmark", action: #selector(send))

    shutterButton.setPreferredSymbolConfiguration(.init(pointSize: 62, weight: .regular), forImageIn: .normal)
    sendButton.backgroundColor = UIColor(red: 0.027, green: 0.757, blue: 0.376, alpha: 1)
    sendButton.tintColor = .black
    sendButton.layer.cornerRadius = 24
    spinner.color = .white
    spinner.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(spinner)

    let safe = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      closeButton.topAnchor.constraint(equalTo: safe.topAnchor, constant: 4),
      closeButton.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 12),
      stage.topAnchor.constraint(equalTo: closeButton.bottomAnchor, constant: 4),
      stage.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      stage.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      stage.bottomAnchor.constraint(equalTo: shutterButton.topAnchor, constant: -10),
      photoView.topAnchor.constraint(equalTo: stage.topAnchor),
      photoView.bottomAnchor.constraint(equalTo: stage.bottomAnchor),
      photoView.leadingAnchor.constraint(equalTo: stage.leadingAnchor),
      photoView.trailingAnchor.constraint(equalTo: stage.trailingAnchor),
      shutterButton.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
      shutterButton.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -14),
      shutterButton.widthAnchor.constraint(equalToConstant: 76),
      shutterButton.heightAnchor.constraint(equalToConstant: 76),
      flipButton.centerYAnchor.constraint(equalTo: shutterButton.centerYAnchor),
      flipButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -24),
      retakeButton.centerYAnchor.constraint(equalTo: shutterButton.centerYAnchor),
      retakeButton.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 24),
      sendButton.centerYAnchor.constraint(equalTo: shutterButton.centerYAnchor),
      sendButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -24),
      spinner.centerXAnchor.constraint(equalTo: stage.centerXAnchor),
      spinner.centerYAnchor.constraint(equalTo: stage.centerYAnchor),
    ])
    updateControls()
  }

  private func configure(_ button: UIButton, _ label: String, icon: String, action: Selector) {
    button.translatesAutoresizingMaskIntoConstraints = false
    button.setImage(UIImage(systemName: icon), for: .normal)
    button.setPreferredSymbolConfiguration(.init(pointSize: 24, weight: .medium), forImageIn: .normal)
    button.tintColor = .white
    button.accessibilityLabel = label
    button.addTarget(self, action: action, for: .touchUpInside)
    view.addSubview(button)
    NSLayoutConstraint.activate([
      button.widthAnchor.constraint(greaterThanOrEqualToConstant: 48),
      button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48),
    ])
  }

  private func updateControls() {
    let reviewing = photoView.image != nil
    photoView.isHidden = !reviewing
    preview.isHidden = reviewing
    shutterButton.isHidden = reviewing
    flipButton.isHidden = reviewing || AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) == nil
    retakeButton.isHidden = !reviewing
    sendButton.isHidden = !reviewing
    [shutterButton, flipButton, retakeButton, sendButton].forEach { $0.isEnabled = !busy }
    if busy { spinner.startAnimating() } else { spinner.stopAnimating() }
  }
}
