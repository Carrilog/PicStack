import Foundation
import SwiftUI

// MARK: - API & Manifest Models (100% parity with PicStack /api/v1/sync/manifest)

struct PicStackManifestResponse: Codable {
    let ok: Bool?
    let libraryName: String
    let syncVersion: Int
    let stats: PicStackStats
    let folders: [PicStackFolder]
    let tags: [PicStackTag]
    let assets: [PicStackAsset]
}

struct PicStackHealthResponse: Codable {
    let ok: Bool?
    let app: String?
    let version: String?
    let libraryName: String?
    let syncVersion: Int?
    let stats: PicStackStats?
}

struct PicStackStats: Codable, Hashable {
    let all: Int
    let groups: Int
    let uncategorized: Int
    let untagged: Int
    let trash: Int
    let totalImages: Int
    let totalBytes: Int64
    let tags: Int

    static let empty = PicStackStats(
        all: 0,
        groups: 0,
        uncategorized: 0,
        untagged: 0,
        trash: 0,
        totalImages: 0,
        totalBytes: 0,
        tags: 0
    )

    init(
        all: Int = 0,
        groups: Int = 0,
        uncategorized: Int = 0,
        untagged: Int = 0,
        trash: Int = 0,
        totalImages: Int = 0,
        totalBytes: Int64 = 0,
        tags: Int = 0
    ) {
        self.all = all
        self.groups = groups
        self.uncategorized = uncategorized
        self.untagged = untagged
        self.trash = trash
        self.totalImages = totalImages
        self.totalBytes = totalBytes
        self.tags = tags
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        all = (try? c.decode(Int.self, forKey: .all)) ?? 0
        groups = (try? c.decode(Int.self, forKey: .groups)) ?? 0
        uncategorized = (try? c.decode(Int.self, forKey: .uncategorized)) ?? 0
        untagged = (try? c.decode(Int.self, forKey: .untagged)) ?? 0
        trash = (try? c.decode(Int.self, forKey: .trash)) ?? 0
        totalImages = (try? c.decode(Int.self, forKey: .totalImages)) ?? 0
        totalBytes = (try? c.decode(Int64.self, forKey: .totalBytes)) ?? 0
        tags = (try? c.decode(Int.self, forKey: .tags)) ?? 0
    }
}

struct PicStackFolder: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let parentId: String?
    let color: String
    let icon: String
    let description: String
    let sortOrder: Int
    let directCount: Int
    let createdAt: Double
    let updatedAt: Double

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        parentId = try? c.decodeIfPresent(String.self, forKey: .parentId)
        color = (try? c.decode(String.self, forKey: .color)) ?? ""
        icon = (try? c.decode(String.self, forKey: .icon)) ?? ""
        description = (try? c.decode(String.self, forKey: .description)) ?? ""
        sortOrder = (try? c.decode(Int.self, forKey: .sortOrder)) ?? 0
        directCount = (try? c.decode(Int.self, forKey: .directCount)) ?? 0
        createdAt = (try? c.decode(Double.self, forKey: .createdAt)) ?? 0
        updatedAt = (try? c.decode(Double.self, forKey: .updatedAt)) ?? 0
    }
}

struct PicStackTag: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let color: String
    let groupName: String
    let count: Int?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        color = (try? c.decode(String.self, forKey: .color)) ?? ""
        groupName = (try? c.decode(String.self, forKey: .groupName)) ?? ""
        count = try? c.decodeIfPresent(Int.self, forKey: .count)
    }
}

struct PicStackMediaItem: Codable, Identifiable, Hashable {
    let id: String
    let assetId: String
    let filename: String
    let thumbFilename: String
    let url: String
    let thumbUrl: String
    let originalName: String
    let ext: String
    let mimeType: String
    let width: Int
    let height: Int
    let fileSize: Int64
    let colors: [String]
    let caption: String
    let aiDescription: String
    let tags: [PicStackTag]
    let sourceUrl: String
    let sortOrder: Int
    let createdAt: Double

    var aspectRatio: CGFloat {
        guard width > 0, height > 0 else { return 0.78 }
        return min(1.7, max(0.54, CGFloat(width) / CGFloat(height)))
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        assetId = (try? c.decode(String.self, forKey: .assetId)) ?? ""
        filename = (try? c.decode(String.self, forKey: .filename)) ?? ""
        thumbFilename = (try? c.decode(String.self, forKey: .thumbFilename)) ?? ""
        url = (try? c.decode(String.self, forKey: .url)) ?? ""
        thumbUrl = (try? c.decode(String.self, forKey: .thumbUrl)) ?? ""
        originalName = (try? c.decode(String.self, forKey: .originalName)) ?? ""
        ext = (try? c.decode(String.self, forKey: .ext)) ?? ""
        mimeType = (try? c.decode(String.self, forKey: .mimeType)) ?? ""
        width = (try? c.decode(Int.self, forKey: .width)) ?? 0
        height = (try? c.decode(Int.self, forKey: .height)) ?? 0
        fileSize = (try? c.decode(Int64.self, forKey: .fileSize)) ?? 0
        colors = (try? c.decode([String].self, forKey: .colors)) ?? []
        caption = (try? c.decode(String.self, forKey: .caption)) ?? ""
        aiDescription = (try? c.decode(String.self, forKey: .aiDescription)) ?? ""
        tags = (try? c.decode([PicStackTag].self, forKey: .tags)) ?? []
        sourceUrl = (try? c.decode(String.self, forKey: .sourceUrl)) ?? ""
        sortOrder = (try? c.decode(Int.self, forKey: .sortOrder)) ?? 0
        createdAt = (try? c.decode(Double.self, forKey: .createdAt)) ?? 0
    }
}

struct PicStackAsset: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let description: String
    let aiDescription: String
    let isGroup: Bool
    let coverImageId: String?
    let images: [PicStackMediaItem]
    let imageCount: Int
    let totalSize: Int64
    let folderId: String?
    let sourceUrl: String
    let sourceType: String
    let author: String
    let rating: Int
    let dominantColors: [String]
    let tags: [PicStackTag]
    let isTrashed: Bool
    let lastViewedAt: Double?
    let createdAt: Double
    let updatedAt: Double

    /// Orders images with the cover photo first to match desktop StackCard & Lightbox order
    var orderedImages: [PicStackMediaItem] {
        guard !images.isEmpty else { return [] }
        guard let coverId = coverImageId,
              let idx = images.firstIndex(where: { $0.id == coverId }),
              idx > 0
        else { return images }
        return [images[idx]] + images[0..<idx] + images[(idx + 1)...]
    }

    var coverMedia: PicStackMediaItem? {
        orderedImages.first
    }

    var isStackedGroup: Bool {
        isGroup && images.count > 1
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = (try? c.decode(String.self, forKey: .title)) ?? ""
        description = (try? c.decode(String.self, forKey: .description)) ?? ""
        aiDescription = (try? c.decode(String.self, forKey: .aiDescription)) ?? ""
        isGroup = (try? c.decode(Bool.self, forKey: .isGroup)) ?? false
        coverImageId = try? c.decodeIfPresent(String.self, forKey: .coverImageId)
        images = (try? c.decode([PicStackMediaItem].self, forKey: .images)) ?? []
        imageCount = (try? c.decode(Int.self, forKey: .imageCount)) ?? images.count
        totalSize = (try? c.decode(Int64.self, forKey: .totalSize)) ?? 0
        folderId = try? c.decodeIfPresent(String.self, forKey: .folderId)
        sourceUrl = (try? c.decode(String.self, forKey: .sourceUrl)) ?? ""
        sourceType = (try? c.decode(String.self, forKey: .sourceType)) ?? "local"
        author = (try? c.decode(String.self, forKey: .author)) ?? ""
        rating = (try? c.decode(Int.self, forKey: .rating)) ?? 0
        dominantColors = (try? c.decode([String].self, forKey: .dominantColors)) ?? []
        tags = (try? c.decode([PicStackTag].self, forKey: .tags)) ?? []
        isTrashed = (try? c.decode(Bool.self, forKey: .isTrashed)) ?? false
        lastViewedAt = try? c.decodeIfPresent(Double.self, forKey: .lastViewedAt)
        createdAt = (try? c.decode(Double.self, forKey: .createdAt)) ?? 0
        updatedAt = (try? c.decode(Double.self, forKey: .updatedAt)) ?? 0
    }
}

struct StoredLibrarySnapshot: Codable {
    let libraryName: String
    let syncVersion: Int
    let savedAt: Date
    let stats: PicStackStats
    let folders: [PicStackFolder]
    let tags: [PicStackTag]
    let assets: [PicStackAsset]
}

// MARK: - App State Enums

enum SmartViewMode: String, CaseIterable, Identifiable {
    case all
    case groups
    case recent
    case random
    case uncategorized
    case untagged

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: return "全部图库"
        case .groups: return "叠图组图"
        case .recent: return "最近使用"
        case .random: return "随机灵感"
        case .uncategorized: return "未分类"
        case .untagged: return "未标签"
        }
    }

    var systemImage: String {
        switch self {
        case .all: return "photo.on.rectangle.angled"
        case .groups: return "square.stack.3d.up"
        case .recent: return "clock"
        case .random: return "shuffle"
        case .uncategorized: return "tray"
        case .untagged: return "tag.slash"
        }
    }
}

enum AssetTypeFilter: String, CaseIterable, Identifiable {
    case all = "全部"
    case group = "仅组图"
    case single = "仅散图"

    var id: String { rawValue }
}

enum SortField: String, CaseIterable, Identifiable {
    case createdAt = "添加时间"
    case updatedAt = "更新时间"
    case imageCount = "组图张数"
    case rating = "评分"
    case title = "名称"

    var id: String { rawValue }
}

enum GalleryLayoutMode: String {
    case waterfall
    case grid
}

enum AppAppearanceTheme: String, CaseIterable, Identifiable {
    case glassDark = "glass-dark"
    case glassLight = "glass-light"
    case classicDark = "classic-dark"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .glassDark: return "玻璃深色"
        case .glassLight: return "玻璃浅色"
        case .classicDark: return "经典深色"
        }
    }

    var systemImage: String {
        switch self {
        case .glassDark: return "sparkles"
        case .glassLight: return "sun.max.fill"
        case .classicDark: return "moon.fill"
        }
    }

    var isGlass: Bool { self != .classicDark }
    var isLight: Bool { self == .glassLight }

    var preferredColorScheme: ColorScheme {
        self == .glassLight ? .light : .dark
    }
}

// MARK: - Color Matching Helpers (Exact parity with server db.js colorDistance <= 85)

enum ColorMatchHelper {
    static let swatches: [String] = [
        "#DC2626", "#EA580C", "#EAB308", "#16A34A",
        "#0891B2", "#2563EB", "#7C3AED", "#DB2777",
        "#E5E7EB", "#6B7280", "#18181B",
    ]

    static func rgb(from hex: String) -> (Double, Double, Double)? {
        let cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "#", with: "")
        guard cleaned.count == 6, let value = UInt64(cleaned, radix: 16) else { return nil }
        return (
            Double((value >> 16) & 0xFF),
            Double((value >> 8) & 0xFF),
            Double(value & 0xFF)
        )
    }

    static func distance(_ hexA: String, _ hexB: String) -> Double {
        guard let a = rgb(from: hexA), let b = rgb(from: hexB) else { return .infinity }
        let dr = a.0 - b.0
        let dg = a.1 - b.1
        let db = a.2 - b.2
        return sqrt(dr * dr + dg * dg + db * db)
    }
}
