import ImageIO
import UIKit

private final class AvatarRedirectGuard: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                  completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

/// One in-memory session and cache per mounted account. Never forward a bearer
/// credential to a URL supplied by a different origin or a redirect.
@MainActor
final class ThreadAvatarLoader {
  private let origin: URL?
  private let session: URLSession
  private let cache = NSCache<NSString, UIImage>()
  private(set) var authToken: String?

  init(configuration: URLSessionConfiguration = .ephemeral) {
    let base = Bundle.main.object(forInfoDictionaryKey: "MiaoxunAPIBaseURL") as? String
    origin = base.flatMap { URL(string: $0.trimmingCharacters(in: .whitespacesAndNewlines)) }
    configuration.urlCache = nil
    configuration.urlCredentialStorage = nil
    configuration.httpCookieStorage = nil
    session = URLSession(configuration: configuration, delegate: AvatarRedirectGuard(), delegateQueue: nil)
    cache.countLimit = 96
    cache.totalCostLimit = 8 * 1024 * 1024
  }

  deinit { session.invalidateAndCancel() }

  func setToken(_ token: String?) {
    guard token != authToken else { return }
    cache.removeAllObjects()
    authToken = token
  }

  func cachedImage(_ address: String) -> UIImage? {
    cache.object(forKey: address as NSString)
  }

  func load(_ address: String) async -> UIImage? {
    guard !Task.isCancelled, let token = authToken, !token.isEmpty,
          let origin, let url = URL(string: address),
          let scheme = origin.scheme?.lowercased(), ["http", "https"].contains(scheme),
          url.scheme?.lowercased() == scheme, let host = origin.host,
          url.host?.lowercased() == host.lowercased(),
          (url.port ?? port(for: scheme)) == (origin.port ?? port(for: scheme)),
          url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
          url.path.range(of: #"^/api/agent-avatar-assets/[a-fA-F0-9-]{36}/[a-f0-9]{64}\.webp$"#,
                         options: .regularExpression) != nil else { return nil }
    var request = URLRequest(url: url, timeoutInterval: 15)
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    guard let (data, response) = try? await session.data(for: request),
          let http = response as? HTTPURLResponse, http.statusCode == 200,
          http.url == url, data.count <= 2 * 1024 * 1024,
          let thumbnail = await Self.thumbnail(data),
          !Task.isCancelled, token == authToken else { return nil }
    let image = UIImage(cgImage: thumbnail)
    cache.setObject(image, forKey: address as NSString, cost: thumbnail.bytesPerRow * thumbnail.height)
    return image
  }

  private func port(for scheme: String) -> Int {
    scheme == "https" ? 443 : 80
  }

  // Decode off the main actor, sized for a 44 pt avatar on a 3x display.
  private nonisolated static func thumbnail(_ data: Data) async -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: 132,
    ] as CFDictionary)
  }
}
