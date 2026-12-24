import Foundation
import UIKit

/// Persistent offline-first local storage for PicStackMobile.
/// Stores manifest JSON + thumbnails + full-resolution originals inside
/// `Application Support/PicStackLibrary` so the app opens instantaneously offline forever.
final class LocalLibraryStore {
    static let shared = LocalLibraryStore()

    private let fileManager = FileManager.default
    let rootDir: URL
    let thumbsDir: URL
    let originalsDir: URL
    private let manifestFile: URL
    private let memoryCache = NSCache<NSString, UIImage>()

    private init() {
        let appSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        rootDir = appSupport.appendingPathComponent("PicStackLibrary", isDirectory: true)
        thumbsDir = rootDir.appendingPathComponent("thumbs", isDirectory: true)
        originalsDir = rootDir.appendingPathComponent("originals", isDirectory: true)
        manifestFile = rootDir.appendingPathComponent("manifest.json")

        try? fileManager.createDirectory(at: thumbsDir, withIntermediateDirectories: true)
        try? fileManager.createDirectory(at: originalsDir, withIntermediateDirectories: true)

        // Exclude cached downloads from iCloud backup so large photo libraries don't bloat iCloud quota
        var excluded = rootDir
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try? excluded.setResourceValues(resourceValues)

        memoryCache.countLimit = 240
        memoryCache.totalCostLimit = 140 * 1024 * 1024
    }

    // MARK: - Snapshot Persistence

    func saveSnapshot(_ snapshot: StoredLibrarySnapshot) {
        do {
            let data = try JSONEncoder().encode(snapshot)
            try data.write(to: manifestFile, options: .atomic)
        } catch {
            // Non-fatal
        }
    }

    func loadSnapshot() -> StoredLibrarySnapshot? {
        guard let data = try? Data(contentsOf: manifestFile) else { return nil }
        return try? JSONDecoder().decode(StoredLibrarySnapshot.self, from: data)
    }

    // MARK: - Media File Paths

    private func safeFilename(_ name: String) -> String {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return UUID().uuidString }
        return trimmed.replacingOccurrences(of: "/", with: "_")
    }

    func thumbFileURL(for media: PicStackMediaItem) -> URL {
        let name = media.thumbFilename.isEmpty ? "\(media.id).webp" : media.thumbFilename
        return thumbsDir.appendingPathComponent(safeFilename(name))
    }

    func originalFileURL(for media: PicStackMediaItem) -> URL {
        let name = media.filename.isEmpty ? "\(media.id).jpg" : media.filename
        return originalsDir.appendingPathComponent(safeFilename(name))
    }

    func hasThumb(for media: PicStackMediaItem) -> Bool {
        fileManager.fileExists(atPath: thumbFileURL(for: media).path)
    }

    func hasOriginal(for media: PicStackMediaItem) -> Bool {
        fileManager.fileExists(atPath: originalFileURL(for: media).path)
    }

    func saveThumbData(_ data: Data, for media: PicStackMediaItem) throws {
        let url = thumbFileURL(for: media)
        try data.write(to: url, options: .atomic)
        if let image = UIImage(data: data) {
            memoryCache.setObject(image, forKey: url.path as NSString, cost: data.count)
        }
    }

    func saveOriginalData(_ data: Data, for media: PicStackMediaItem) throws {
        let url = originalFileURL(for: media)
        try data.write(to: url, options: .atomic)
        if let image = UIImage(data: data) {
            memoryCache.setObject(image, forKey: url.path as NSString, cost: data.count)
        }
    }

    func cachedUIImage(at url: URL) -> UIImage? {
        if let hit = memoryCache.object(forKey: url.path as NSString) {
            return hit
        }
        guard fileManager.fileExists(atPath: url.path),
              let data = try? Data(contentsOf: url),
              let image = UIImage(data: data)
        else { return nil }
        memoryCache.setObject(image, forKey: url.path as NSString, cost: data.count)
        return image
    }

    /// Removes orphaned cached thumbnails/originals that were deleted on Mac
    func pruneOrphans(validAssets: [PicStackAsset]) {
        var validThumbNames = Set<String>()
        var validOrigNames = Set<String>()
        for asset in validAssets {
            for img in asset.images {
                validThumbNames.insert(thumbFileURL(for: img).lastPathComponent)
                validOrigNames.insert(originalFileURL(for: img).lastPathComponent)
            }
        }
        pruneDirectory(thumbsDir, keeping: validThumbNames)
        pruneDirectory(originalsDir, keeping: validOrigNames)
    }

    private func pruneDirectory(_ dir: URL, keeping validNames: Set<String>) {
        guard let items = try? fileManager.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else {
            return
        }
        for url in items where !validNames.contains(url.lastPathComponent) {
            try? fileManager.removeItem(at: url)
            memoryCache.removeObject(forKey: url.path as NSString)
        }
    }

    func computeDiskStats(assets: [PicStackAsset]) -> (thumbs: Int, originals: Int, totalBytes: Int64) {
        var thumbCount = 0
        var origCount = 0
        for asset in assets {
            for img in asset.images {
                if hasThumb(for: img) { thumbCount += 1 }
                if hasOriginal(for: img) { origCount += 1 }
            }
        }
        let bytes = directoryByteSize(thumbsDir) + directoryByteSize(originalsDir)
        return (thumbCount, origCount, bytes)
    }

    private func directoryByteSize(_ dir: URL) -> Int64 {
        guard let items = try? fileManager.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.fileSizeKey]
        ) else { return 0 }
        var total: Int64 = 0
        for url in items {
            if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize {
                total += Int64(size)
            }
        }
        return total
    }

    func clearMediaCache(clearOriginalsOnly: Bool = false) {
        memoryCache.removeAllObjects()
        if !clearOriginalsOnly {
            try? fileManager.removeItem(at: thumbsDir)
            try? fileManager.createDirectory(at: thumbsDir, withIntermediateDirectories: true)
        }
        try? fileManager.removeItem(at: originalsDir)
        try? fileManager.createDirectory(at: originalsDir, withIntermediateDirectories: true)
    }
}
