import SwiftUI

/// Pairing, LAN / Hotspot Sync & Offline Storage Management Sheet
struct SyncSheetView: View {
    @ObservedObject var sync: SyncManager
    @Environment(\.dismiss) private var dismiss

    @State private var urlDraft: String = ""
    @State private var showQRScanner: Bool = false
    @State private var selectedFolderId: String = ""
    @State private var confirmClearCache: Bool = false

    var body: some View {
        let p = GlassPalette(theme: sync.theme)

        ZStack {
            LiquidGlassBackdrop(theme: sync.theme)

            VStack(spacing: 0) {
                // Sheet Header
                HStack {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.triangle.2.circlepath.circle.fill")
                            .font(.system(size: 18))
                            .foregroundStyle(p.accent)
                        Text("局域网同步与离线存储")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(p.primaryText)
                    }
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 13.5, weight: .semibold))
                            .foregroundStyle(p.mutedText)
                            .frame(width: 30, height: 30)
                            .background(Circle().fill(p.chipBackground))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 18)
                .padding(.vertical, 14)

                Divider().overlay(p.hairline)

                ScrollView {
                    VStack(spacing: 14) {
                        // 1. Connection & Pairing Card
                        VStack(alignment: .leading, spacing: 12) {
                            HStack {
                                Circle()
                                    .fill(sync.isConnectedToMac ? Color.green : Color.orange)
                                    .frame(width: 8, height: 8)
                                Text(sync.isConnectedToMac ? "已连接电脑端 PicStack" : "当前离线浏览（本地独立可用）")
                                    .font(.system(size: 13.5, weight: .semibold))
                                    .foregroundStyle(p.primaryText)
                                Spacer()
                                Button {
                                    Task { await sync.checkServerReachability() }
                                } label: {
                                    Text("检测")
                                        .font(.system(size: 11.5, weight: .medium))
                                        .foregroundStyle(p.accent)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 4)
                                        .background(Capsule().fill(p.accentSoft))
                                }
                                .buttonStyle(.plain)
                            }

                            Text("支持家庭 Wi-Fi 与手机个人热点直连（不走流量）。首次连接可扫码，之后点击历史地址即可一键切换。")
                                .font(.system(size: 11.5))
                                .foregroundStyle(p.mutedText)

                            HStack(spacing: 8) {
                                TextField("http://192.168.x.x:41600", text: $urlDraft)
                                    .font(.system(size: 13, design: .monospaced))
                                    .foregroundStyle(p.primaryText)
                                    .keyboardType(.URL)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .padding(.horizontal, 12)
                                    .frame(height: 38)
                                    .background(Capsule().fill(p.wellBackground))
                                    .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))

                                Button {
                                    showQRScanner = true
                                } label: {
                                    Image(systemName: "qrcode.viewfinder")
                                        .font(.system(size: 16, weight: .semibold))
                                        .frame(width: 38, height: 38)
                                        .liquidSapphireButton()
                                }
                                .buttonStyle(.plain)
                            }

                            if !sync.recentServers.isEmpty {
                                ScrollView(.horizontal, showsIndicators: false) {
                                    HStack(spacing: 6) {
                                        ForEach(sync.recentServers, id: \.self) { addr in
                                            Button {
                                                urlDraft = addr
                                                sync.serverURL = addr
                                                Task { await sync.checkServerReachability() }
                                            } label: {
                                                Text(addr.replacingOccurrences(of: "http://", with: ""))
                                                    .font(.system(size: 11, design: .monospaced))
                                                    .foregroundStyle(urlDraft == addr ? p.accent : p.secondaryText)
                                                    .padding(.horizontal, 10)
                                                    .padding(.vertical, 5)
                                                    .background(Capsule().fill(urlDraft == addr ? p.accentSoft : p.chipBackground))
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                }
                            }
                        }
                        .padding(16)
                        .liquidGlassPanel(theme: sync.theme, cornerRadius: 20)

                        // 2. Offline Storage Stats & Sync Actions Card
                        VStack(alignment: .leading, spacing: 12) {
                            HStack(spacing: 8) {
                                statTile(
                                    value: "\(sync.cachedThumbCount)/\(sync.stats.totalImages)",
                                    label: "本地预览图",
                                    palette: p
                                )
                                statTile(
                                    value: "\(sync.cachedOriginalCount)/\(sync.stats.totalImages)",
                                    label: "本地无损原图",
                                    palette: p
                                )
                                statTile(
                                    value: formatBytes(sync.localCacheBytes),
                                    label: sync.lastSyncedAt.map { formatDate($0) } ?? "尚未同步",
                                    palette: p
                                )
                            }

                            if sync.isSyncing {
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack {
                                        Text(sync.syncModeLabel)
                                            .font(.system(size: 12))
                                            .foregroundStyle(p.secondaryText)
                                        Spacer()
                                        if sync.syncTotal > 0 {
                                            Text("\(sync.syncDone)/\(sync.syncTotal)")
                                                .font(.system(size: 11.5).monospacedDigit())
                                                .foregroundStyle(p.mutedText)
                                        }
                                    }
                                    ProgressView(
                                        value: sync.syncTotal > 0 ? Double(sync.syncDone) : 0.2,
                                        total: sync.syncTotal > 0 ? Double(sync.syncTotal) : 1.0
                                    )
                                    .tint(p.accent)
                                }
                                .padding(.vertical, 4)
                            }

                            Button {
                                Task {
                                    await sync.syncLibrary(includeOriginals: false, overrideServerURL: urlDraft)
                                }
                            } label: {
                                HStack(spacing: 8) {
                                    Image(systemName: "arrow.down.circle.fill")
                                        .font(.system(size: 15))
                                    Text("同步全库到本机（轻量快速 · 640×960 高清预览）")
                                        .font(.system(size: 13, weight: .semibold))
                                }
                                .frame(maxWidth: .infinity)
                                .frame(height: 44)
                                .liquidSapphireButton()
                            }
                            .buttonStyle(.plain)
                            .disabled(sync.isSyncing)
                            .opacity(sync.isSyncing ? 0.55 : 1)

                            Button {
                                Task {
                                    await sync.syncLibrary(includeOriginals: true, overrideServerURL: urlDraft)
                                }
                            } label: {
                                HStack(spacing: 8) {
                                    Image(systemName: "internaldrive.fill")
                                        .font(.system(size: 14))
                                        .foregroundStyle(p.accent)
                                    Text("同步全库含无损原图（离线放大无损细节）")
                                        .font(.system(size: 12.5, weight: .medium))
                                        .foregroundStyle(p.primaryText)
                                }
                                .frame(maxWidth: .infinity)
                                .frame(height: 42)
                                .background(Capsule().fill(p.chipBackground))
                                .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))
                            }
                            .buttonStyle(.plain)
                            .disabled(sync.isSyncing)
                            .opacity(sync.isSyncing ? 0.55 : 1)

                            // Per-Folder Original Download
                            if !sync.folders.isEmpty {
                                Divider().overlay(p.hairline)
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("按文件夹下载高清原图（适合外拍 / 精选参考）")
                                        .font(.system(size: 11.5))
                                        .foregroundStyle(p.mutedText)

                                    HStack(spacing: 8) {
                                        Menu {
                                            ForEach(sync.folders) { folder in
                                                Button(folder.name) {
                                                    selectedFolderId = folder.id
                                                }
                                            }
                                        } label: {
                                            HStack {
                                                Image(systemName: "folder.fill")
                                                    .font(.system(size: 12))
                                                    .foregroundStyle(p.accent)
                                                Text(
                                                    sync.folders.first(where: { $0.id == selectedFolderId })?.name
                                                        ?? sync.folders.first?.name
                                                        ?? "选择文件夹"
                                                )
                                                .font(.system(size: 12.5))
                                                .foregroundStyle(p.primaryText)
                                                .lineLimit(1)
                                                Spacer()
                                                Image(systemName: "chevron.up.chevron.down")
                                                    .font(.system(size: 10.5))
                                                    .foregroundStyle(p.mutedText)
                                            }
                                            .padding(.horizontal, 12)
                                            .frame(height: 36)
                                            .background(Capsule().fill(p.wellBackground))
                                            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))
                                        }

                                        Button {
                                            let fid = selectedFolderId.isEmpty ? sync.folders.first?.id : selectedFolderId
                                            Task {
                                                await sync.syncLibrary(
                                                    includeOriginals: true,
                                                    onlyFolderId: fid,
                                                    overrideServerURL: urlDraft
                                                )
                                            }
                                        } label: {
                                            Text("下载原图")
                                                .font(.system(size: 12, weight: .semibold))
                                                .foregroundStyle(p.accent)
                                                .padding(.horizontal, 14)
                                                .frame(height: 36)
                                                .background(Capsule().fill(p.accentSoft))
                                        }
                                        .buttonStyle(.plain)
                                        .disabled(sync.isSyncing)
                                    }
                                }
                            }

                            if sync.cachedThumbCount > 0 || sync.cachedOriginalCount > 0 {
                                Button(role: .destructive) {
                                    confirmClearCache = true
                                } label: {
                                    HStack(spacing: 5) {
                                        Image(systemName: "trash")
                                            .font(.system(size: 11.5))
                                        Text("清理本机离线图片缓存")
                                            .font(.system(size: 12))
                                    }
                                    .foregroundStyle(.red.opacity(0.85))
                                    .frame(maxWidth: .infinity)
                                    .padding(.top, 4)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(16)
                        .liquidGlassPanel(theme: sync.theme, cornerRadius: 20)

                        // 3. Appearance Theme Switcher Card
                        VStack(alignment: .leading, spacing: 10) {
                            Text("界面外观风格")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(p.primaryText)

                            HStack(spacing: 4) {
                                ForEach(AppAppearanceTheme.allCases) { opt in
                                    let active = sync.theme == opt
                                    Button {
                                        withAnimation(.easeInOut(duration: 0.2)) {
                                            sync.theme = opt
                                        }
                                    } label: {
                                        HStack(spacing: 5) {
                                            Image(systemName: opt.systemImage)
                                                .font(.system(size: 12))
                                            Text(opt.label)
                                                .font(.system(size: 12, weight: active ? .semibold : .regular))
                                        }
                                        .foregroundStyle(active ? p.primaryText : p.mutedText)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 8)
                                        .background {
                                            if active {
                                                Capsule().fill(p.activeItemFill)
                                            }
                                        }
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(3)
                            .background(Capsule().fill(p.wellBackground))
                            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.7))
                        }
                        .padding(16)
                        .liquidGlassPanel(theme: sync.theme, cornerRadius: 20)
                    }
                    .padding(16)
                }
            }
        }
        .onAppear {
            urlDraft = sync.serverURL
            if selectedFolderId.isEmpty {
                selectedFolderId = sync.activeFolderId ?? sync.folders.first?.id ?? ""
            }
            sync.refreshDiskStats()
            Task { await sync.checkServerReachability() }
        }
        .fullScreenCover(isPresented: $showQRScanner) {
            QRScannerView { scanned in
                let normalized = SyncManager.normalizeServerURL(scanned)
                urlDraft = normalized
                Task {
                    await sync.syncLibrary(includeOriginals: false, overrideServerURL: normalized)
                }
            }
        }
        .confirmationDialog("清理本机离线图片缓存？", isPresented: $confirmClearCache, titleVisibility: .visible) {
            if sync.cachedOriginalCount > 0 {
                Button("仅清理无损原图（保留缩略图）", role: .destructive) {
                    sync.clearCachedMedia(originalsOnly: true)
                }
            }
            Button("清理全部本地图片缓存", role: .destructive) {
                sync.clearCachedMedia(originalsOnly: false)
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("仅删除手机/iPad 上的离线缓存，不会影响 Mac 电脑上的原图。")
        }
    }

    private func statTile(value: String, label: String, palette p: GlassPalette) -> some View {
        VStack(spacing: 3) {
            Text(value)
                .font(.system(size: 13.5, weight: .semibold).monospacedDigit())
                .foregroundStyle(p.primaryText)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(label)
                .font(.system(size: 10.5))
                .foregroundStyle(p.mutedText)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .padding(.horizontal, 6)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(p.wellBackground))
    }

    private func formatBytes(_ bytes: Int64) -> String {
        if bytes <= 0 { return "0 MB" }
        if bytes < 1024 * 1024 { return "\(bytes / 1024) KB" }
        if bytes < 1024 * 1024 * 1024 {
            return String(format: "%.1f MB", Double(bytes) / 1024.0 / 1024.0)
        }
        return String(format: "%.2f GB", Double(bytes) / 1024.0 / 1024.0 / 1024.0)
    }

    private func formatDate(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "MM/dd HH:mm"
        return f.string(from: date)
    }
}
