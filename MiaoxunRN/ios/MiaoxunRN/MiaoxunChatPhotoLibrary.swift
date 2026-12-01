import ImageIO
import Photos
import PhotosUI
import React
import UIKit
import UniformTypeIdentifiers

@objc(MiaoxunChatPhotoLibrary)
final class MiaoxunChatPhotoLibrary: NSObject {
  private let files = DispatchQueue(label: "com.miaoxun.chat-photo-library", qos: .userInitiated)
  private let imageManager = PHImageManager()
  private let resourceManager = PHAssetResourceManager.default()
  private static let originalMaxBytes = 8 * 1024 * 1024
  private static let originalMaxPixels = 25_000_000
  private let directory = FileManager.default.temporaryDirectory
    .appendingPathComponent("MiaoxunChatPhotoLibrary", isDirectory: true)

  override init() {
    super.init()
    let directory = self.directory
    files.async {
      if FileManager.default.fileExists(atPath: directory.path) {
        do { try FileManager.default.removeItem(at: directory) }
        catch { NSLog("Miaoxun album temporary cleanup failed") }
      }
    }
  }

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(access:resolver:rejecter:)
  func access(_ request: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    if request && status == .notDetermined {
      PHPhotoLibrary.requestAuthorization(for: .readWrite) { resolve(self.accessName($0)) }
    } else {
      resolve(accessName(status))
    }
  }

  private func accessName(_ status: PHAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "granted"
    case .limited: return "limited"
    default: return "denied"
    }
  }

  @objc(manageLimited:rejecter:)
  func manageLimited(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard PHPhotoLibrary.authorizationStatus(for: .readWrite) == .limited,
            let presenter = RCTPresentedViewController(), presenter.viewIfLoaded?.window != nil else {
        reject("chat_photo_permissions", "Unable to open selected photo permissions.", nil)
        return
      }
      PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: presenter) { _ in resolve(nil) }
    }
  }

  private func isPhotoAlbum(_ collection: PHAssetCollection) -> Bool {
    if collection.assetCollectionType == .album { return true }
    guard collection.assetCollectionType == .smartAlbum else { return false }
    switch collection.assetCollectionSubtype {
    case .smartAlbumFavorites, .smartAlbumScreenshots, .smartAlbumSelfPortraits,
         .smartAlbumLivePhotos, .smartAlbumPanoramas, .smartAlbumBursts,
         .smartAlbumDepthEffect, .smartAlbumAnimated, .smartAlbumLongExposures,
         .smartAlbumRAW:
      return true
    default:
      return false
    }
  }

  private func photoAssets(in collection: PHAssetCollection?, options: PHFetchOptions) -> PHFetchResult<PHAsset> {
    if let collection {
      // Match the user-library source used by the ungrouped image fetch.
      options.includeAssetSourceTypes = .typeUserLibrary
      options.predicate = NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue)
      return PHAsset.fetchAssets(in: collection, options: options)
    }
    return PHAsset.fetchAssets(with: .image, options: options)
  }

  @objc(getAlbums:rejecter:)
  func getAlbums(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    files.async {
      let access = self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      guard access != "denied" else {
        resolve(["access": access, "albums": []])
        return
      }

      let options = PHFetchOptions()
      options.fetchLimit = 1
      var albums: [String: String] = [:]
      for type: PHAssetCollectionType in [.album, .smartAlbum] {
        let collections = PHAssetCollection.fetchAssetCollections(with: type, subtype: .any, options: nil)
        collections.enumerateObjects { collection, _, _ in
          guard self.isPhotoAlbum(collection),
                let title = collection.localizedTitle,
                !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                self.photoAssets(in: collection, options: options).count > 0 else { return }
          albums[collection.localIdentifier] = title
        }
      }

      let sortedAlbums = albums.sorted { left, right in
        let order = left.value.localizedStandardCompare(right.value)
        return order == .orderedSame ? left.key < right.key : order == .orderedAscending
      }
      guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access else {
        reject("chat_photo_permissions", "Photo access changed while reading albums.", nil)
        return
      }
      resolve(["access": access, "albums": sortedAlbums.map { ["id": $0.key, "title": $0.value] }])
    }
  }

  @objc(list:limit:albumId:resolver:rejecter:)
  func list(_ offset: NSNumber, limit: NSNumber, albumId: String?, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let start = offset.intValue
    let count = limit.intValue
    guard start >= 0, start <= Int.max - 100, (1...96).contains(count) else {
      reject("chat_photo_page", "Invalid photo page.", nil)
      return
    }
    if let albumId, albumId.isEmpty || albumId.count > 512 {
      reject("chat_photo_album", "Invalid photo album.", nil)
      return
    }
    files.async {
      let access = self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      guard access != "denied" else {
        reject("chat_photo_permissions", "Photo access is unavailable.", nil)
        return
      }
      let collection: PHAssetCollection?
      if let albumId {
        guard let found = PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: [albumId], options: nil).firstObject,
              self.isPhotoAlbum(found) else {
          reject("chat_photo_album", "This photo album is unavailable.", nil)
          return
        }
        collection = found
      } else {
        collection = nil
      }
      let options = PHFetchOptions()
      options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
      options.fetchLimit = start + count + 1
      let assets = self.photoAssets(in: collection, options: options)
      let end = min(assets.count, start + count)
      let photos: [[String: Any]] = start < end ? (start..<end).map { index in
        let asset = assets.object(at: index)
        return ["id": asset.localIdentifier]
      } : []
      guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access else {
        reject("chat_photo_permissions", "Photo access changed while reading photos.", nil)
        return
      }
      resolve(["items": photos, "hasMore": end < assets.count])
    }
  }

  @objc(image:size:export:resolver:rejecter:)
  func image(_ id: String, size: NSNumber, export: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let dimension = size.intValue
    guard !id.isEmpty, id.count <= 512, (96...2560).contains(dimension) else {
      reject("chat_photo_invalid", "Invalid photo request.", nil)
      return
    }
    files.async {
      let access = self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      guard access != "denied",
            let asset = self.visibleAsset(id),
            asset.mediaType == .image else {
        reject("chat_photo_unavailable", "This photo is unavailable.", nil)
        return
      }
      let completion = ChatPhotoRequestCompletion()
      let request = self.requestCurrentImage(asset, dimension: dimension) { image, _ in
        self.files.async {
          guard completion.finish() else { return }
          guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access,
                self.visibleAsset(id) != nil else {
            reject("chat_photo_permissions", "Photo access changed while reading this photo.", nil)
            return
          }
          guard let image, let data = image.jpegData(compressionQuality: export ? 0.9 : 0.78),
                !data.isEmpty, data.count <= 8 * 1024 * 1024 else {
            reject("chat_photo_unavailable", "Could not read this photo. It may still be in iCloud.", nil)
            return
          }
          guard export else {
            resolve("data:image/jpeg;base64," + data.base64EncodedString())
            return
          }
          self.saveExport(
            data, width: Int(image.size.width * image.scale), height: Int(image.size.height * image.scale),
            failure: "Could not prepare this photo.", resolver: resolve, rejecter: reject
          )
        }
      }
      self.files.asyncAfter(deadline: .now() + (dimension > 320 ? 30 : 5)) {
        guard completion.finish() else { return }
        self.imageManager.cancelImageRequest(request)
        reject("chat_photo_timeout", "Photo loading timed out.", nil)
      }
    }
  }

  private func requestCurrentImage(
    _ asset: PHAsset,
    dimension: Int,
    completion: @escaping (UIImage?, [AnyHashable: Any]?) -> Void
  ) -> PHImageRequestID {
    let options = PHImageRequestOptions()
    options.isNetworkAccessAllowed = dimension > 320
    options.resizeMode = .exact
    options.deliveryMode = .highQualityFormat
    options.version = .current
    let target = CGSize(width: dimension, height: dimension)
    return imageManager.requestImage(for: asset, targetSize: target, contentMode: .aspectFit, options: options) { image, info in
      guard info?[PHImageResultIsDegradedKey] as? Bool != true else { return }
      completion(image, info)
    }
  }

  @objc(editedImage:turns:x:y:width:height:resolver:rejecter:)
  func editedImage(
    _ id: String,
    turns: NSNumber,
    x: NSNumber,
    y: NSNumber,
    width: NSNumber,
    height: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard !id.isEmpty, id.count <= 512,
          let edit = ChatPhotoEdit(turns: turns, x: x, y: y, width: width, height: height) else {
      reject("chat_photo_edit_invalid", "Invalid photo crop or rotation.", nil)
      return
    }
    files.async {
      let access = self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      guard access != "denied" else {
        reject("chat_photo_edit_permission", "Photo access is unavailable.", nil)
        return
      }
      guard let asset = self.visibleAsset(id), asset.mediaType == .image else {
        reject("chat_photo_unavailable", "This photo is unavailable.", nil)
        return
      }
      let completion = ChatPhotoRequestCompletion()
      let request = self.requestCurrentImage(asset, dimension: ChatPhotoEdit.maxDimension) { image, info in
        self.files.async {
          guard completion.finish() else { return }
          guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access,
                self.visibleAsset(id) != nil else {
            reject("chat_photo_edit_permission", "Photo access changed while preparing the edit.", nil)
            return
          }
          guard let image, info?[PHImageCancelledKey] as? Bool != true, info?[PHImageErrorKey] == nil else {
            reject("chat_photo_unavailable", "Could not read this photo. It may still be in iCloud.", nil)
            return
          }
          guard let rendered = edit.render(image), !rendered.bytes.isEmpty else {
            reject("chat_photo_edit_render", "Could not render the edited photo.", nil)
            return
          }
          guard rendered.bytes.count <= 8 * 1024 * 1024 else {
            reject("chat_photo_edit_too_large", "The edited photo is larger than 8 MiB.", nil)
            return
          }
          guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access,
                self.visibleAsset(id) != nil else {
            reject("chat_photo_edit_permission", "Photo access changed while preparing the edit.", nil)
            return
          }
          self.saveExport(
            rendered.bytes, width: rendered.width, height: rendered.height,
            failure: "Could not prepare the edited photo.", resolver: resolve, rejecter: reject
          )
        }
      }
      self.files.asyncAfter(deadline: .now() + 30) {
        guard completion.finish() else { return }
        self.imageManager.cancelImageRequest(request)
        reject("chat_photo_timeout", "Photo loading timed out.", nil)
      }
    }
  }

  private func saveExport(
    _ bytes: Data,
    width: Int,
    height: Int,
    failure: String,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    do {
      let key = UUID().uuidString.lowercased()
      let url = directory.appendingPathComponent(key + ".jpg")
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      try bytes.write(to: url, options: [.atomic, .completeFileProtection])
      resolve([
        "uri": url.absoluteString, "chatAlbumKey": key,
        "originalFilename": url.lastPathComponent, "mimeType": "image/jpeg",
        "byteSize": bytes.count, "width": width, "height": height, "kind": "image",
      ])
    } catch {
      reject("chat_photo_export", failure, error)
    }
  }

  private func visibleAsset(_ id: String) -> PHAsset? {
    let options = PHFetchOptions()
    options.includeHiddenAssets = false
    return PHAsset.fetchAssets(withLocalIdentifiers: [id], options: options).firstObject
  }

  private static func originalDimensionsFit(width: Int, height: Int) -> Bool {
    width > 0 && height > 0 && width <= originalMaxPixels / height
  }

  @objc(originalImage:resolver:rejecter:)
  func originalImage(_ id: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard !id.isEmpty, id.count <= 512 else {
      reject("chat_photo_invalid", "Invalid photo request.", nil)
      return
    }
    files.async {
      let access = self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      guard access != "denied" else {
        reject("chat_photo_original_permission", "Photo access is unavailable.", nil)
        return
      }
      guard let asset = self.visibleAsset(id), asset.mediaType == .image else {
        reject("chat_photo_unavailable", "This photo is unavailable.", nil)
        return
      }

      // The primary photo resource contains the original pixels. Edited
      // renditions and RAW alternates are separate resources.
      let originals = PHAssetResource.assetResources(for: asset).filter { $0.type == .photo }
      guard originals.count == 1, let resource = originals.first else {
        reject("chat_photo_original_unsupported", "This photo does not have a supported original JPEG.", nil)
        return
      }
      let format: UTType?
      if #available(iOS 26.0, *) {
        format = resource.contentType
      } else {
        format = UTType(resource.uniformTypeIdentifier)
      }
      guard format == .jpeg else {
        reject("chat_photo_original_unsupported", "Only original JPEG photos can be sent.", nil)
        return
      }
      if #available(iOS 16.0, *), resource.pixelWidth > 0, resource.pixelHeight > 0,
         !Self.originalDimensionsFit(width: resource.pixelWidth, height: resource.pixelHeight) {
        reject("chat_photo_original_dimensions", "The original photo is too large in pixels.", nil)
        return
      }

      let options = PHAssetResourceRequestOptions()
      options.isNetworkAccessAllowed = true
      let read = ChatOriginalPhotoRead()
      read.request = self.resourceManager.requestData(for: resource, options: options) { data in
        // Copy Photos-owned chunks during the callback and keep the buffer
        // bounded even if the file queue is busy.
        guard read.append(data, limit: Self.originalMaxBytes) else { return }
        self.files.async {
          guard read.completion.finish() else { return }
          self.resourceManager.cancelDataRequest(read.request)
          reject("chat_photo_original_too_large", "The original photo is larger than 8 MiB.", nil)
        }
      } completionHandler: { error in
        self.files.async {
          guard read.completion.finish() else { return }
          let (bytes, exceededLimit) = read.takeBytes()
          if exceededLimit {
            reject("chat_photo_original_too_large", "The original photo is larger than 8 MiB.", nil)
            return
          }
          guard self.accessName(PHPhotoLibrary.authorizationStatus(for: .readWrite)) == access,
                self.visibleAsset(id) != nil else {
            reject("chat_photo_original_permission", "Photo access changed while reading the original.", nil)
            return
          }
          guard error == nil, let bytes, !bytes.isEmpty else {
            reject("chat_photo_unavailable", "Could not read the original photo. It may still be in iCloud.", nil)
            return
          }
          self.saveOriginalJPEG(bytes, resolver: resolve, rejecter: reject)
        }
      }
      self.files.asyncAfter(deadline: .now() + 30) {
        guard read.completion.finish() else { return }
        _ = read.takeBytes()
        self.resourceManager.cancelDataRequest(read.request)
        reject("chat_photo_timeout", "Original photo loading timed out.", nil)
      }
    }
  }

  private func saveOriginalJPEG(_ bytes: Data, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let options = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithData(bytes as CFData, options),
          CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
          CGImageSourceGetStatus(source) == .statusComplete else {
      reject("chat_photo_original_unsupported", "The original photo is not a readable JPEG.", nil)
      return
    }
    guard let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, options) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int,
          let height = properties[kCGImagePropertyPixelHeight] as? Int,
          Self.originalDimensionsFit(width: width, height: height) else {
      reject("chat_photo_original_dimensions", "The original photo has unsupported dimensions.", nil)
      return
    }
    let orientation = properties[kCGImagePropertyOrientation] as? Int ?? 1
    let rotated = (5...8).contains(orientation)
    saveExport(
      bytes, width: rotated ? height : width, height: rotated ? width : height,
      failure: "Could not prepare the original photo.", resolver: resolve, rejecter: reject
    )
  }

  @objc(release:resolver:rejecter:)
  func release(_ key: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let uuid = UUID(uuidString: key) else {
      reject("chat_photo_invalid", "Invalid temporary photo.", nil)
      return
    }
    files.async {
      do {
        let url = self.directory.appendingPathComponent(uuid.uuidString.lowercased() + ".jpg")
        if FileManager.default.fileExists(atPath: url.path) {
          try FileManager.default.removeItem(at: url)
        }
        resolve(nil)
      } catch {
        reject("chat_photo_cleanup", "Could not remove the temporary photo.", error)
      }
    }
  }
}

private struct ChatPhotoEdit {
  static let maxDimension = 2560
  private let turns: Int
  private let crop: CGRect

  init?(turns: NSNumber, x: NSNumber, y: NSNumber, width: NSNumber, height: NSNumber) {
    let rotation = turns.doubleValue
    guard rotation.isFinite, (0...3).contains(rotation), rotation.rounded() == rotation else { return nil }
    let left = x.doubleValue
    let top = y.doubleValue
    let cropWidth = width.doubleValue
    let cropHeight = height.doubleValue
    let epsilon = 0.000001
    guard left.isFinite, top.isFinite, cropWidth.isFinite, cropHeight.isFinite,
          (0..<1).contains(left), (0..<1).contains(top),
          cropWidth > 0, cropWidth <= 1, cropHeight > 0, cropHeight <= 1,
          left + cropWidth <= 1 + epsilon, top + cropHeight <= 1 + epsilon else { return nil }
    self.turns = Int(rotation)
    crop = CGRect(x: left, y: top, width: min(cropWidth, 1 - left), height: min(cropHeight, 1 - top))
  }

  func render(_ source: UIImage) -> (bytes: Data, width: Int, height: Int)? {
    let pixels = CGSize(width: source.size.width * source.scale, height: source.size.height * source.scale)
    guard pixels.width.isFinite, pixels.height.isFinite, pixels.width > 0, pixels.height > 0 else { return nil }
    let scale = min(1, CGFloat(Self.maxDimension) / max(pixels.width, pixels.height))
    let width = max(1, (pixels.width * scale).rounded())
    let height = max(1, (pixels.height * scale).rounded())
    let rotatedWidth = turns % 2 == 0 ? width : height
    let rotatedHeight = turns % 2 == 0 ? height : width
    let left = min(rotatedWidth - 1, floor(crop.minX * rotatedWidth))
    let top = min(rotatedHeight - 1, floor(crop.minY * rotatedHeight))
    let right = min(rotatedWidth, max(left + 1, ceil(crop.maxX * rotatedWidth)))
    let bottom = min(rotatedHeight, max(top + 1, ceil(crop.maxY * rotatedHeight)))
    let outputSize = CGSize(width: right - left, height: bottom - top)

    // UIKit's drawing coordinates are top-left and UIImage draws upright,
    // including mirrored EXIF orientations, before applying this rotation.
    let rotation: CGAffineTransform
    switch turns {
    case 1: rotation = CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: height, ty: 0)
    case 2: rotation = CGAffineTransform(a: -1, b: 0, c: 0, d: -1, tx: width, ty: height)
    case 3: rotation = CGAffineTransform(a: 0, b: -1, c: 1, d: 0, tx: 0, ty: width)
    default: rotation = .identity
    }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    format.preferredRange = .standard
    let image = UIGraphicsImageRenderer(size: outputSize, format: format).image { render in
      render.cgContext.translateBy(x: -left, y: -top)
      render.cgContext.concatenate(rotation)
      source.draw(in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    guard let bytes = image.jpegData(compressionQuality: 0.9) else { return nil }
    return (bytes, Int(outputSize.width), Int(outputSize.height))
  }
}

private final class ChatPhotoRequestCompletion {
  private var completed = false

  func finish() -> Bool {
    guard !completed else { return false }
    completed = true
    return true
  }
}

private final class ChatOriginalPhotoRead {
  // Only the module's serial file queue accesses the request and completion.
  var request = PHInvalidAssetResourceDataRequestID
  let completion = ChatPhotoRequestCompletion()
  private let lock = NSLock()
  private var bytes: Data? = Data()
  private var exceededLimit = false

  func append(_ chunk: Data, limit: Int) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard let count = bytes?.count else { return false }
    if chunk.count > limit - count {
      bytes = nil
      exceededLimit = true
      return true
    }
    bytes?.append(chunk)
    return false
  }

  func takeBytes() -> (Data?, Bool) {
    lock.lock()
    defer { lock.unlock() }
    let result = bytes
    bytes = nil
    return (result, exceededLimit)
  }
}
