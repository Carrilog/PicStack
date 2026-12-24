import Foundation
import SwiftUI
import UIKit

@MainActor
final class SyncManager: ObservableObject {
    // MARK: - Persisted Preferences
    @Published var serverURL: String {
        didSet { UserDefaults.standard.set(serverURL, forKey: Keys.serverURL) }
    }
    @Published var recentServers: [String] {
        didSet { UserDefaults.standard.set(recentServers, forKey: Keys.recentServers) }
    }
    @Published var theme: AppAppearanceTheme {
        didSet { UserDefaults.standard.set(theme.rawValue, forKey: Keys.theme) }
    }

    // MARK: - Library Data (Loaded immediately from local disk — 100% offline-ready!)
    @Published var libraryName: String = "PicStack 叠图库"
    @Published var syncVersion: Int = 0
    @Published var lastSyncedAt: Date? = nil
    @Published var stats: PicStackStats = .empty
    @Published var folders: [PicStackFolder] = []
    @Published var tags: [PicStackTag] = []
    @Published var assets: [PicStackAsset] = []

    // MARK: - Local Cache Telemetry
    @Published var cachedThumbCount: Int = 0
    @Published var cachedOriginalCount: Int = 0
    @Published var localCacheBytes: Int64 = 0

    // MARK: - Connection & Sync Progress
    @Published var isConnectedToMac: Bool = false
    @Published var isSyncing: Bool = false
    @Published var syncModeLabel: String = ""
    @Published var syncDone: Int = 0
    @Published var syncTotal: Int = 0
    @Published var toastMessage: String? = nil
    @Published var toastIsError: Bool = false

    // MARK: - Navigation & Multi-Dimensional Filtering
    @Published var activeView: SmartViewMode = .all
    @Published var activeFolderId: String? = nil
    @Published var layoutMode: GalleryLayoutMode = .waterfall
    @Published var searchQuery: String = ""
    @Published var filterTagIds: Set<String> = []
    @Published var filterType: AssetTypeFilter = .all
    @Published var filterMinRating: Int = 0
    @Published var filterColor: String = ""
    @Published var sortField: SortField = .createdAt
    @Published var sortAscending: Bool = false
    @Published private var randomSeedOrder: [String: Int] = [:]

    // MARK: - Local Selection & Ambient Accent
    @Published var selectedAssetForLightbox: PicStackAsset? = nil
    @Published var lightboxInitialIndex: Int = 0

    private let store = LocalLibraryStore.shared
    private let session: URLSession
    private var toastTask: Task<Void, Never>?

    private enum Keys {
        static let serverURL = "picstack_ios_server_url"
        static let recentServers = "picstack_ios_recent_servers"
        static let theme = "picstack_ios_theme"
    }

    init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 12
        cfg.timeoutIntervalForResource = 60
        cfg.waitsForConnectivity = false
        self.session = URLSession(configuration: cfg)

        self.serverURL = UserDefaults.standard.string(forKey: Keys.serverURL) ?? ""
        self.recentServers = UserDefaults.standard.stringArray(forKey: Keys.recentServers) ?? []
        let savedTheme = UserDefaults.standard.string(forKey: Keys.theme) ?? AppAppearanceTheme.glassDark.rawValue
        self.theme = AppAppearanceTheme(rawValue: savedTheme) ?? .glassDark

        loadFromLocalDisk()
        Task { await checkServerReachability() }
    }

    // MARK: - Offline-First Boot

    func loadFromLocalDisk() {
        if let snap = store.loadSnapshot() {
            libraryName = snap.libraryName
            syncVersion = snap.syncVersion
            lastSyncedAt = snap.savedAt
            stats = snap.stats
            folders = snap.folders
            tags = snap.tags
            assets = snap.assets
        }
        refreshDiskStats()
    }

    func refreshDiskStats() {
        let currentAssets = assets
        let disk = store.computeDiskStats(assets: currentAssets)
        cachedThumbCount = disk.thumbs
        cachedOriginalCount = disk.originals
        localCacheBytes = disk.totalBytes
    }

    // MARK: - Toast Helper

    func showToast(_ message: String, isError: Bool = false) {
        toastTask?.cancel()
        toastMessage = message
        toastIsError = isError
        toastTask = Task {
            try? await Task.sleep(nanoseconds: 2_800_000_000)
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) {
                toastMessage = nil
            }
        }
    }

    // MARK: - Server Normalization & Pairing

    static func normalizeServerURL(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty { return "" }
        if !s.lowercased().hasPrefix("http://") && !s.lowercased().hasPrefix("https://") {
            s = "http://\(s)"
        }
        while s.hasSuffix("/") {
            s.removeLast()
        }
        if let comps = URLComponents(string: s), let host = comps.host, !host.isEmpty {
            let scheme = comps.scheme ?? "http"
            let port = comps.port ?? 41600
            return "\(scheme)://\(host):\(port)"
        }
        return s
    }

    func rememberServer(_ normalized: String) {
        guard !normalized.isEmpty else { return }
        serverURL = normalized
        var list = recentServers.filter { $0 != normalized }
        list.insert(normalized, at: 0)
        recentServers = Array(list.prefix(5))
    }

    func checkServerReachability() async {
        let base = Self.normalizeServerURL(serverURL)
        guard !base.isEmpty, let url = URL(string: "\(base)/api/v1/health") else {
            isConnectedToMac = false
            return
        }
        do {
            var req = URLRequest(url: url)
            req.timeoutInterval = 3.5
            let (data, resp) = try await session.data(for: req)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                isConnectedToMac = false
                return
            }
            let decoded = try? JSONDecoder().decode(PicStackHealthResponse.self, from: data)
            isConnectedToMac = (decoded?.ok ?? true)
        } catch {
            isConnectedToMac = false
        }
    }

    // MARK: - Full / Incremental / Per-Folder Offline Sync

    func syncLibrary(
        includeOriginals: Bool = false,
        onlyFolderId: String? = nil,
        overrideServerURL: String? = nil
    ) async {
        guard !isSyncing else { return }
        let base = Self.normalizeServerURL(overrideServerURL ?? serverURL)
        guard !base.isEmpty, let manifestURL = URL(string: "\(base)/api/v1/sync/manifest") else {
            showToast("请先扫描电脑端二维码或输入局域网地址", isError: true)
            return
        }

        rememberServer(base)
        isSyncing = true
        syncDone = 0
        syncTotal = 0
        syncModeLabel = onlyFolderId != nil
            ? "正在同步文件夹高清原图"
            : (includeOriginals ? "正在同步全库高清原图" : "正在同步全库索引与缩略图")

        defer {
            isSyncing = false
            refreshDiskStats()
        }

        do {
            let (data, resp) = try await session.data(from: manifestURL)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                isConnectedToMac = false
                showToast("连接电脑端失败，请确认与 Mac 在同一 Wi-Fi 或热点下", isError: true)
                return
            }

            let manifest = try JSONDecoder().decode(PicStackManifestResponse.self, from: data)
            isConnectedToMac = true

            let snapshot = StoredLibrarySnapshot(
                libraryName: manifest.libraryName,
                syncVersion: manifest.syncVersion,
                savedAt: Date(),
                stats: manifest.stats,
                folders: manifest.folders,
                tags: manifest.tags,
                assets: manifest.assets
            )

            // Immediately persist metadata & update UI so browsing works right away!
            store.saveSnapshot(snapshot)
            store.pruneOrphans(validAssets: manifest.assets)
            libraryName = snapshot.libraryName
            syncVersion = snapshot.syncVersion
            lastSyncedAt = snapshot.savedAt
            stats = snapshot.stats
            folders = snapshot.folders
            tags = snapshot.tags
            assets = snapshot.assets

            // Determine media jobs to download (skip files already saved locally!)
            let folderScope: Set<String>? = onlyFolderId.map { subtreeFolderIds(rootId: $0) }
            let targetAssets: [PicStackAsset] = manifest.assets.filter { asset in
                guard let scope = folderScope else { return true }
                guard let fid = asset.folderId else { return false }
                return scope.contains(fid)
            }

            struct DownloadJob {
                let media: PicStackMediaItem
                let isOriginal: Bool
                let remotePath: String
            }

            var jobs: [DownloadJob] = []
            for asset in targetAssets {
                for img in asset.images {
                    if !img.thumbUrl.isEmpty && !store.hasThumb(for: img) {
                        jobs.append(DownloadJob(media: img, isOriginal: false, remotePath: img.thumbUrl))
                    }
                    if includeOriginals && !img.url.isEmpty && !store.hasOriginal(for: img) {
                        jobs.append(DownloadJob(media: img, isOriginal: true, remotePath: img.url))
                    }
                }
            }

            syncTotal = jobs.count
            syncDone = 0

            if !jobs.isEmpty {
                let maxConcurrent = includeOriginals ? 4 : 6
                let sessionRef = session
                let storeRef = store

                await withTaskGroup(of: Bool.self) { group in
                    var nextIndex = 0

                    func enqueueNext() {
                        guard nextIndex < jobs.count else { return }
                        let job = jobs[nextIndex]
                        nextIndex += 1
                        group.addTask {
                            guard let fileURL = URL(string: "\(base)\(job.remotePath)") else {
                                return false
                            }
                            do {
                                let (bytes, r) = try await sessionRef.data(from: fileURL)
                                guard let h = r as? HTTPURLResponse, (200..<300).contains(h.statusCode) else {
                                    return false
                                }
                                if job.isOriginal {
                                    try storeRef.saveOriginalData(bytes, for: job.media)
                                } else {
                                    try storeRef.saveThumbData(bytes, for: job.media)
                                }
                                return true
                            } catch {
                                return false
                            }
                        }
                    }

                    for _ in 0..<min(maxConcurrent, jobs.count) {
                        enqueueNext()
                    }

                    for await _ in group {
                        syncDone += 1
                        enqueueNext()
                    }
                }
            }

            refreshDiskStats()
            if jobs.isEmpty {
                showToast("已是最新（全库 \(stats.totalImages) 张图均已离线就绪）")
            } else if let fid = onlyFolderId,
                      let fname = folders.first(where: { $0.id == fid })?.name {
                showToast("已完成「\(fname)」高清原图离线同步")
            } else if includeOriginals {
                showToast("已完成全库无损原图离线同步（共 \(cachedOriginalCount) 张）")
            } else {
                showToast("同步完成，\(cachedThumbCount) 张高清预览图已就绪")
            }
        } catch {
            isConnectedToMac = false
            showToast("无法连接电脑：请检查 Mac 端 PicStack 是否运行及局域网地址", isError: true)
        }
    }

    /// Opportunistically fetches and caches a single original image when opening Lightbox online
    func fetchOriginalIfOnline(for media: PicStackMediaItem) async -> UIImage? {
        if let local = store.cachedUIImage(at: store.originalFileURL(for: media)) {
            return local
        }
        let base = Self.normalizeServerURL(serverURL)
        guard !base.isEmpty, !media.url.isEmpty, let remote = URL(string: "\(base)\(media.url)") else {
            return nil
        }
        do {
            var req = URLRequest(url: remote)
            req.timeoutInterval = 8
            let (data, resp) = try await session.data(for: req)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                return nil
            }
            try? store.saveOriginalData(data, for: media)
            refreshDiskStats()
            isConnectedToMac = true
            return UIImage(data: data)
        } catch {
            return nil
        }
    }

    func clearCachedMedia(originalsOnly: Bool = false) {
        store.clearMediaCache(clearOriginalsOnly: originalsOnly)
        refreshDiskStats()
        showToast(originalsOnly ? "已清理本地无损原图（保留缩略图）" : "已清理本机离线图片缓存")
    }

    // MARK: - Folder Tree Helpers

    func childrenFolders(of parentId: String?) -> [PicStackFolder] {
        folders.filter { $0.parentId == parentId }
    }

    func subtreeFolderIds(rootId: String) -> Set<String> {
        var childrenMap: [String: [String]] = [:]
        for f in folders {
            if let pid = f.parentId {
                childrenMap[pid, default: []].append(f.id)
            }
        }
        var visited = Set<String>()
        var stack = [rootId]
        while let cur = stack.popLast() {
            if visited.contains(cur) { continue }
            visited.insert(cur)
            stack.append(contentsOf: childrenMap[cur] ?? [])
        }
        return visited
    }

    func recursiveFolderCount(folderId: String) -> Int {
        let ids = subtreeFolderIds(rootId: folderId)
        return assets.filter { asset in
            guard !asset.isTrashed, let fid = asset.folderId else { return false }
            return ids.contains(fid)
        }.count
    }

    // MARK: - Multi-Dimensional Offline Filtering & Sorting (100% Parity with Desktop!)

    var activeFilterCount: Int {
        filterTagIds.count
            + (filterType != .all ? 1 : 0)
            + (filterMinRating > 0 ? 1 : 0)
            + (filterColor.isEmpty ? 0 : 1)
    }

    var currentHeaderTitle: String {
        if let fid = activeFolderId, let folder = folders.first(where: { $0.id == fid }) {
            return folder.name
        }
        return activeView.label
    }

    func toggleTagFilter(_ tagId: String) {
        if filterTagIds.contains(tagId) {
            filterTagIds.remove(tagId)
        } else {
            filterTagIds.insert(tagId)
        }
    }

    func selectSmartView(_ view: SmartViewMode) {
        activeFolderId = nil
        activeView = view
        if view == .random {
            reshuffleRandomOrder()
        }
    }

    func selectFolder(_ folderId: String?) {
        activeFolderId = folderId
        activeView = .all
    }

    func reshuffleRandomOrder() {
        let ids = assets.map(\.id).shuffled()
        var map: [String: Int] = [:]
        for (idx, id) in ids.enumerated() {
            map[id] = idx
        }
        randomSeedOrder = map
    }

    func clearAllFilters() {
        searchQuery = ""
        filterTagIds = []
        filterType = .all
        filterMinRating = 0
        filterColor = ""
    }

    var filteredAssets: [PicStackAsset] {
        var list = assets.filter { !$0.isTrashed }

        // 1. Folder or Smart View scope
        if let fid = activeFolderId {
            let scope = subtreeFolderIds(rootId: fid)
            list = list.filter { asset in
                guard let afid = asset.folderId else { return false }
                return scope.contains(afid)
            }
        } else {
            switch activeView {
            case .all, .recent, .random:
                break
            case .groups:
                list = list.filter { $0.isStackedGroup }
            case .uncategorized:
                list = list.filter { $0.folderId == nil }
            case .untagged:
                list = list.filter { asset in
                    asset.tags.isEmpty && asset.images.allSatisfy { $0.tags.isEmpty }
                }
            }
        }

        // 2. Type filter
        switch filterType {
        case .all: break
        case .group: list = list.filter { $0.isStackedGroup }
        case .single: list = list.filter { !$0.isStackedGroup }
        }

        // 3. Rating filter
        if filterMinRating > 0 {
            list = list.filter { $0.rating >= filterMinRating }
        }

        // 4. Search query (title, description, author, AI description, group tags, per-photo tags & captions)
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !q.isEmpty {
            list = list.filter { asset in
                if asset.title.lowercased().contains(q) { return true }
                if asset.description.lowercased().contains(q) { return true }
                if asset.author.lowercased().contains(q) { return true }
                if asset.aiDescription.lowercased().contains(q) { return true }
                if asset.tags.contains(where: { $0.name.lowercased().contains(q) }) { return true }
                if asset.images.contains(where: { img in
                    img.caption.lowercased().contains(q)
                        || img.tags.contains(where: { $0.name.lowercased().contains(q) })
                }) {
                    return true
                }
                return false
            }
        }

        // 5. Tag filters (matches asset tags OR any member image tag!)
        if !filterTagIds.isEmpty {
            list = list.filter { asset in
                var present = Set(asset.tags.map(\.id))
                for img in asset.images {
                    for t in img.tags { present.insert(t.id) }
                }
                return filterTagIds.isSubset(of: present)
            }
        }

        // 6. Dominant color match (Euclidean distance <= 85, sorted by closest match!)
        if !filterColor.isEmpty {
            let target = filterColor
            return list
                .compactMap { asset -> (PicStackAsset, Double)? in
                    let allColors = asset.dominantColors + asset.images.flatMap(\.colors)
                    var minDist = Double.infinity
                    for c in allColors {
                        let d = ColorMatchHelper.distance(c, target)
                        if d < minDist { minDist = d }
                    }
                    return minDist <= 85 ? (asset, minDist) : nil
                }
                .sorted { $0.1 < $1.1 }
                .map(\.0)
        }

        // 7. Special view sorting
        if activeView == .random {
            return list.sorted {
                (randomSeedOrder[$0.id] ?? 0) < (randomSeedOrder[$1.id] ?? 0)
            }
        }

        if activeView == .recent {
            return list.sorted {
                ($0.lastViewedAt ?? $0.updatedAt) > ($1.lastViewedAt ?? $1.updatedAt)
            }
        }

        // 8. Standard sort field
        return list.sorted { lhs, rhs in
            let asc: Bool
            switch sortField {
            case .title:
                asc = lhs.title.localizedCompare(rhs.title) == .orderedAscending
            case .rating:
                asc = lhs.rating < rhs.rating
            case .imageCount:
                asc = lhs.imageCount < rhs.imageCount
            case .updatedAt:
                asc = lhs.updatedAt < rhs.updatedAt
            case .createdAt:
                asc = lhs.createdAt < rhs.createdAt
            }
            return sortAscending ? asc : !asc
        }
    }

    func openAsset(_ asset: PicStackAsset, imageIndex: Int = 0) {
        lightboxInitialIndex = imageIndex
        selectedAssetForLightbox = asset
    }
}
