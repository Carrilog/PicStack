import SwiftUI

/// Left slide-out Liquid Glass sidebar drawer: Smart Views + Multi-Level Collapsible Folder Tree
struct FolderDrawerView: View {
    @ObservedObject var sync: SyncManager
    let onClose: () -> Void

    @State private var folderQuery: String = ""
    @State private var collapsedFolderIds: Set<String> = []

    var body: some View {
        let p = GlassPalette(theme: sync.theme)

        VStack(spacing: 0) {
            // Drawer Header
            HStack(spacing: 10) {
                ZStack {
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(p.accent)
                    Image(systemName: "square.stack.3d.up.fill")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.white)
                }
                .frame(width: 28, height: 28)

                VStack(alignment: .leading, spacing: 2) {
                    Text(sync.libraryName)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(p.primaryText)
                        .lineLimit(1)

                    HStack(spacing: 5) {
                        Circle()
                            .fill(sync.isConnectedToMac ? Color.green : Color.orange)
                            .frame(width: 6, height: 6)
                        Text(sync.isConnectedToMac ? "局域网已连接" : "离线本地库")
                            .font(.system(size: 11))
                            .foregroundStyle(p.mutedText)
                        Text("· \(sync.stats.totalImages) 张")
                            .font(.system(size: 11).monospacedDigit())
                            .foregroundStyle(p.mutedText)
                    }
                }

                Spacer()

                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(p.mutedText)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(p.chipBackground))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)

            Divider().overlay(p.hairline)

            // Scrollable Smart Views + Folder Tree
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(SmartViewMode.allCases) { viewMode in
                        let isActive = sync.activeFolderId == nil && sync.activeView == viewMode
                        Button {
                            sync.selectSmartView(viewMode)
                            onClose()
                        } label: {
                            HStack(spacing: 10) {
                                Image(systemName: viewMode.systemImage)
                                    .font(.system(size: 14, weight: .medium))
                                    .foregroundStyle(isActive ? p.accent : p.mutedText)
                                    .frame(width: 20)
                                Text(viewMode.label)
                                    .font(.system(size: 13.5, weight: isActive ? .semibold : .regular))
                                    .foregroundStyle(isActive ? p.primaryText : p.secondaryText)
                                Spacer()
                                if let count = countForSmartView(viewMode), count > 0 {
                                    Text("\(count)")
                                        .font(.system(size: 11.5).monospacedDigit())
                                        .foregroundStyle(p.mutedText)
                                }
                            }
                            .padding(.horizontal, 12)
                            .frame(height: 38)
                            .background {
                                if isActive {
                                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                                        .fill(p.activeItemFill)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }

                    // Folders Section Header
                    HStack {
                        Text("文件夹 (\(sync.folders.count))")
                            .font(.system(size: 11.5, weight: .medium))
                            .foregroundStyle(p.mutedText)
                        Spacer()
                    }
                    .padding(.horizontal, 12)
                    .padding(.top, 16)
                    .padding(.bottom, 6)

                    let roots = sync.childrenFolders(of: nil)
                    if roots.isEmpty {
                        Text("同步后将显示电脑端文件夹")
                            .font(.system(size: 12))
                            .foregroundStyle(p.mutedText)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                    } else {
                        ForEach(visibleFolderRows(from: roots, depth: 0), id: \.folder.id) { row in
                            folderRowView(row: row, palette: p)
                        }
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 10)
            }

            Divider().overlay(p.hairline)

            // Bottom Folder Search Pill
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 13))
                    .foregroundStyle(p.mutedText)
                TextField("筛选文件夹...", text: $folderQuery)
                    .font(.system(size: 13))
                    .foregroundStyle(p.primaryText)
                    .autocorrectionDisabled()
                if !folderQuery.isEmpty {
                    Button { folderQuery = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 13))
                            .foregroundStyle(p.mutedText)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(Capsule().fill(p.wellBackground))
            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))
            .padding(12)
        }
        .liquidGlassPanel(theme: sync.theme, cornerRadius: 24, elevated: true)
    }

    private struct FolderRow {
        let folder: PicStackFolder
        let depth: Int
        let hasChildren: Bool
        let isExpanded: Bool
    }

    private func folderMatchesQuery(_ folder: PicStackFolder, query: String) -> Bool {
        if query.isEmpty { return true }
        if folder.name.lowercased().contains(query) { return true }
        return sync.childrenFolders(of: folder.id).contains { folderMatchesQuery($0, query: query) }
    }

    private func visibleFolderRows(from list: [PicStackFolder], depth: Int) -> [FolderRow] {
        let q = folderQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        var out: [FolderRow] = []
        for folder in list {
            guard folderMatchesQuery(folder, query: q) else { continue }
            let children = sync.childrenFolders(of: folder.id)
            let isExpanded = !collapsedFolderIds.contains(folder.id) || !q.isEmpty
            out.append(
                FolderRow(
                    folder: folder,
                    depth: depth,
                    hasChildren: !children.isEmpty,
                    isExpanded: isExpanded
                )
            )
            if isExpanded && !children.isEmpty {
                out.append(contentsOf: visibleFolderRows(from: children, depth: depth + 1))
            }
        }
        return out
    }

    private func folderRowView(row: FolderRow, palette p: GlassPalette) -> some View {
        let isActive = sync.activeFolderId == row.folder.id
        let count = sync.recursiveFolderCount(folderId: row.folder.id)
        let folderTint: Color = row.folder.color.isEmpty
            ? (isActive ? p.accent : p.mutedText)
            : Color(hex: row.folder.color, fallback: p.mutedText)

        return HStack(spacing: 6) {
            if row.hasChildren {
                Button {
                    withAnimation(.easeInOut(duration: 0.18)) {
                        if collapsedFolderIds.contains(row.folder.id) {
                            collapsedFolderIds.remove(row.folder.id)
                        } else {
                            collapsedFolderIds.insert(row.folder.id)
                        }
                    }
                } label: {
                    Image(systemName: row.isExpanded ? "chevron.down" : "chevron.right")
                        .font(.system(size: 10.5, weight: .semibold))
                        .foregroundStyle(p.mutedText)
                        .frame(width: 18, height: 28)
                }
                .buttonStyle(.plain)
            } else {
                Spacer().frame(width: 18)
            }

            Button {
                sync.selectFolder(row.folder.id)
                onClose()
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: isActive ? "folder.fill" : "folder")
                        .font(.system(size: 14))
                        .foregroundStyle(folderTint)

                    Text(row.folder.name)
                        .font(.system(size: 13.5, weight: isActive ? .semibold : .regular))
                        .foregroundStyle(isActive ? p.primaryText : p.secondaryText)
                        .lineLimit(1)

                    Spacer()

                    if count > 0 {
                        Text("\(count)")
                            .font(.system(size: 11.5).monospacedDigit())
                            .foregroundStyle(p.mutedText)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.leading, CGFloat(8 + min(row.depth, 4) * 14))
        .padding(.trailing, 12)
        .frame(height: 38)
        .background {
            if isActive {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(p.activeItemFill)
            }
        }
    }

    private func countForSmartView(_ view: SmartViewMode) -> Int? {
        switch view {
        case .all: return sync.stats.all
        case .groups: return sync.stats.groups
        case .uncategorized: return sync.stats.uncategorized
        case .untagged: return sync.stats.untagged
        case .recent, .random: return nil
        }
    }
}
