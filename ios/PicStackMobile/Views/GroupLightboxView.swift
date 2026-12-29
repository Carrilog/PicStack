import SwiftUI
import UIKit

/// Full-screen immersive stacked photo group lightbox with:
/// - Smooth horizontal swipe paging (`TabView(.page)`)
/// - Pinch-to-zoom & double-tap zoom (1x <-> 2.4x)
/// - Zero-broken-image offline resolution (cached original -> cached 640x960 WebP thumb)
/// - Contact Sheet 全组拼图 grid
/// - Bottom floating filmstrip capsule
/// - Liquid Glass Info Sheet with clickable dominant palette & clickable tags
struct GroupLightboxView: View {
    @ObservedObject var sync: SyncManager
    let asset: PicStackAsset
    let initialIndex: Int

    @Environment(\.dismiss) private var dismiss

    @State private var currentIndex: Int = 0
    @State private var sheetMode: Bool = false
    @State private var showInfoSheet: Bool = false
    @State private var loadedOriginalIds: Set<String> = []

    private var images: [PicStackMediaItem] {
        asset.orderedImages
    }

    private var currentMedia: PicStackMediaItem? {
        guard !images.isEmpty else { return nil }
        let safe = min(max(0, currentIndex), images.count - 1)
        return images[safe]
    }

    var body: some View {
        let p = GlassPalette(theme: sync.theme)
        let isGroup = images.count > 1

        ZStack {
            LiquidGlassBackdrop(theme: sync.theme)

            VStack(spacing: 0) {
                // Floating Liquid Glass Top Header Bar
                HStack(spacing: 10) {
                    // Left Pill: Counter + Title + Offline Quality Badge
                    HStack(spacing: 7) {
                        if isGroup {
                            HStack(spacing: 3) {
                                Image(systemName: "square.stack.3d.up.fill")
                                    .font(.system(size: 10, weight: .semibold))
                                    .foregroundStyle(p.accent)
                                Text("\(currentIndex + 1)/\(images.count)")
                                    .font(.system(size: 11.5, weight: .semibold).monospacedDigit())
                                    .foregroundStyle(p.primaryText)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3.5)
                            .background(Capsule().fill(p.chipBackground))
                        }

                        Text(asset.title.isEmpty ? "未命名" : asset.title)
                            .font(.system(size: 13.5, weight: .semibold))
                            .foregroundStyle(p.primaryText)
                            .lineLimit(1)

                        if let cur = currentMedia, !sync.isConnectedToMac {
                            let isOrig = LocalLibraryStore.shared.hasOriginal(for: cur)
                            HStack(spacing: 4) {
                                Circle()
                                    .fill(isOrig ? Color.green : Color.orange)
                                    .frame(width: 6, height: 6)
                                Text(isOrig ? "原图" : "预览")
                                    .font(.system(size: 10, weight: .semibold))
                                    .foregroundStyle(isOrig ? Color.green : Color.orange)
                            }
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2.5)
                            .background(Capsule().fill((isOrig ? Color.green : Color.orange).opacity(0.16)))
                        }
                    }
                    .padding(.horizontal, 12)
                    .frame(height: 40)
                    .liquidGlassCapsule(theme: sync.theme)

                    Spacer(minLength: 4)

                    // Right Pill: Contact Sheet / Info / Save / Close
                    HStack(spacing: 4) {
                        if isGroup {
                            Button {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    sheetMode.toggle()
                                }
                            } label: {
                                HStack(spacing: 4) {
                                    Image(systemName: sheetMode ? "photo" : "square.grid.2x2")
                                        .font(.system(size: 12.5, weight: .medium))
                                    Text(sheetMode ? "单张" : "拼图")
                                        .font(.system(size: 12, weight: .medium))
                                }
                                .foregroundStyle(sheetMode ? .white : p.primaryText)
                                .padding(.horizontal, 10)
                                .frame(height: 30)
                                .background {
                                    if sheetMode {
                                        Capsule().fill(p.accent)
                                    } else {
                                        Capsule().fill(p.chipBackground)
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                        }

                        Button {
                            showInfoSheet = true
                        } label: {
                            Image(systemName: "info.circle")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(p.primaryText)
                                .frame(width: 30, height: 30)
                                .background(Circle().fill(p.chipBackground))
                        }
                        .buttonStyle(.plain)

                        Button {
                            dismiss()
                        } label: {
                            Image(systemName: "xmark")
                                .font(.system(size: 13.5, weight: .semibold))
                                .foregroundStyle(p.primaryText)
                                .frame(width: 30, height: 30)
                                .background(Circle().fill(p.chipBackground))
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.horizontal, 6)
                    .frame(height: 40)
                    .liquidGlassCapsule(theme: sync.theme)
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
                .padding(.bottom, 6)

                // Center Stage: Contact Sheet Grid OR Paging Zoomable Photo Stage
                if sheetMode {
                    ScrollView {
                        let cols = [
                            GridItem(.adaptive(minimum: 148), spacing: 12),
                        ]
                        LazyVGrid(columns: cols, spacing: 12) {
                            ForEach(Array(images.enumerated()), id: \.element.id) { idx, media in
                                Button {
                                    currentIndex = idx
                                    sheetMode = false
                                } label: {
                                    VStack(spacing: 0) {
                                        LocalThumbImageView(media: media, serverURL: sync.serverURL)
                                            .frame(maxWidth: .infinity)
                                            .aspectRatio(0.76, contentMode: .fit)
                                            .clipped()
                                            .contentShape(Rectangle())

                                        HStack {
                                            Text("第 \(idx + 1) 张")
                                                .font(.system(size: 11.5, weight: .medium))
                                                .foregroundStyle(p.primaryText)
                                            Spacer()
                                            if media.width > 0 {
                                                Text("\(media.width)×\(media.height)")
                                                    .font(.system(size: 10.5).monospacedDigit())
                                                    .foregroundStyle(p.mutedText)
                                            }
                                        }
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 7)
                                    }
                                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                    .liquidGlassPanel(theme: sync.theme, cornerRadius: 16)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                                            .strokeBorder(
                                                idx == currentIndex ? p.accent : .clear,
                                                lineWidth: 2
                                            )
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(14)
                    }
                } else {
                    TabView(selection: $currentIndex) {
                        ForEach(Array(images.enumerated()), id: \.element.id) { idx, media in
                            ZoomableLightboxPage(
                                media: media,
                                sync: sync
                            )
                            .tag(idx)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                }

                // Bottom Floating Filmstrip Capsule (for stacked groups!)
                if isGroup && !sheetMode {
                    ScrollViewReader { proxy in
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(Array(images.enumerated()), id: \.element.id) { idx, media in
                                    Button {
                                        withAnimation(.easeInOut(duration: 0.2)) {
                                            currentIndex = idx
                                        }
                                    } label: {
                                        ZStack(alignment: .bottomTrailing) {
                                            LocalThumbImageView(media: media, serverURL: sync.serverURL)
                                                .frame(width: 52, height: 52)
                                                .clipped()
                                                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))

                                            Text("\(idx + 1)")
                                                .font(.system(size: 9, weight: .semibold).monospacedDigit())
                                                .foregroundStyle(.white)
                                                .padding(.horizontal, 4.5)
                                                .padding(.vertical, 1)
                                                .background(Capsule().fill(Color.black.opacity(0.65)))
                                                .padding(3)
                                        }
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 11, style: .continuous)
                                                .strokeBorder(
                                                    idx == currentIndex ? p.accent : Color.white.opacity(0.18),
                                                    lineWidth: idx == currentIndex ? 2 : 0.8
                                                )
                                        )
                                        .scaleEffect(idx == currentIndex ? 1.05 : 0.96)
                                        .opacity(idx == currentIndex ? 1.0 : 0.65)
                                    }
                                    .buttonStyle(.plain)
                                    .id(idx)
                                }
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                        }
                        .onChange(of: currentIndex) { _, newIdx in
                            withAnimation {
                                proxy.scrollTo(newIdx, anchor: .center)
                            }
                        }
                    }
                    .liquidGlassPanel(theme: sync.theme, cornerRadius: 18, elevated: true)
                    .padding(.horizontal, 14)
                    .padding(.bottom, 10)
                }
            }
        }
        .onAppear {
            currentIndex = min(max(0, initialIndex), max(0, images.count - 1))
        }
        .sheet(isPresented: $showInfoSheet) {
            lightboxInfoSheet(palette: p)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .preferredColorScheme(sync.theme.preferredColorScheme)
        }
    }

    // MARK: - Liquid Glass Info Sheet (Clickable Colors & Tags + Copy + Save to Photos)

    private func lightboxInfoSheet(palette p: GlassPalette) -> some View {
        ZStack {
            LiquidGlassBackdrop(theme: sync.theme)

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(asset.title.isEmpty ? "未命名" : asset.title)
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(p.primaryText)

                        HStack(spacing: 10) {
                            if !asset.author.isEmpty {
                                Text("作者：\(asset.author)")
                            }
                            if let cur = currentMedia, cur.width > 0 {
                                Text("\(cur.width) × \(cur.height) · \(cur.ext.uppercased())")
                                    .monospacedDigit()
                            }
                        }
                        .font(.system(size: 12))
                        .foregroundStyle(p.mutedText)
                    }

                    // Dominant Color Palette Bar (1-tap search similar colors!)
                    if !asset.dominantColors.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("主色板（点击按相近色调搜图）")
                                .font(.system(size: 11.5, weight: .medium))
                                .foregroundStyle(p.mutedText)

                            HStack(spacing: 0) {
                                ForEach(asset.dominantColors, id: \.self) { hex in
                                    Button {
                                        sync.filterColor = hex
                                        showInfoSheet = false
                                        dismiss()
                                    } label: {
                                        Color(hex: hex)
                                            .frame(maxWidth: .infinity)
                                            .frame(height: 18)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .clipShape(Capsule())
                            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 1))
                        }
                    }

                    // Description / Xiaohongshu Post Copy
                    if !asset.description.isEmpty {
                        Text(asset.description)
                            .font(.system(size: 13.5))
                            .foregroundStyle(p.secondaryText)
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(p.wellBackground))
                    }

                    // Source URL Link
                    if !asset.sourceUrl.isEmpty, let url = URL(string: asset.sourceUrl) {
                        Link(destination: url) {
                            HStack(spacing: 6) {
                                Image(systemName: "arrow.up.right.square")
                                    .font(.system(size: 13))
                                Text(asset.sourceUrl)
                                    .font(.system(size: 12))
                                    .lineLimit(1)
                                    .truncationMode(.middle)
                            }
                            .foregroundStyle(p.accent)
                        }
                    }

                    // Current Photo Independent Tags & Caption
                    if let cur = currentMedia, (!cur.tags.isEmpty || !cur.caption.isEmpty) {
                        Divider().overlay(p.hairline)
                        VStack(alignment: .leading, spacing: 8) {
                            Text("第 \(currentIndex + 1) 张照片备注与标签")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(p.mutedText)
                            if !cur.caption.isEmpty {
                                Text(cur.caption)
                                    .font(.system(size: 13))
                                    .foregroundStyle(p.secondaryText)
                            }
                            if !cur.tags.isEmpty {
                                FlowWrapLayout(horizontalSpacing: 7, verticalSpacing: 7) {
                                    ForEach(cur.tags) { tag in
                                        tagJumpButton(tag: tag, palette: p)
                                    }
                                }
                            }
                        }
                    }

                    // Group Shared Tags (1-tap filter library!)
                    if !asset.tags.isEmpty {
                        Divider().overlay(p.hairline)
                        VStack(alignment: .leading, spacing: 8) {
                            Text(images.count > 1 ? "整组标签（点击筛选同类）" : "标签（点击筛选同类）")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(p.mutedText)

                            FlowWrapLayout(horizontalSpacing: 7, verticalSpacing: 7) {
                                ForEach(asset.tags) { tag in
                                    tagJumpButton(tag: tag, palette: p)
                                }
                            }
                        }
                    }

                    // Save Current Photo to iOS Photos App
                    if let cur = currentMedia {
                        Divider().overlay(p.hairline)
                        Button {
                            savePhotoToAlbum(media: cur)
                        } label: {
                            HStack(spacing: 7) {
                                Image(systemName: "square.and.arrow.down")
                                    .font(.system(size: 14, weight: .semibold))
                                Text("保存当前图片到手机相册")
                                    .font(.system(size: 13.5, weight: .semibold))
                            }
                            .foregroundStyle(p.primaryText)
                            .frame(maxWidth: .infinity)
                            .frame(height: 42)
                            .background(Capsule().fill(p.chipBackground))
                            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(20)
            }
        }
    }

    private func tagJumpButton(tag: PicStackTag, palette p: GlassPalette) -> some View {
        Button {
            sync.toggleTagFilter(tag.id)
            showInfoSheet = false
            dismiss()
        } label: {
            HStack(spacing: 5) {
                Circle()
                    .fill(Color(hex: tag.color, fallback: .gray))
                    .frame(width: 7, height: 7)
                Text(tag.name)
                    .font(.system(size: 12.5))
                    .foregroundStyle(p.primaryText)
            }
            .padding(.horizontal, 11)
            .padding(.vertical, 6)
            .background(Capsule().fill(p.chipBackground))
            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.6))
        }
        .buttonStyle(.plain)
    }

    private func savePhotoToAlbum(media: PicStackMediaItem) {
        let store = LocalLibraryStore.shared
        let uiImage = store.cachedUIImage(at: store.originalFileURL(for: media))
            ?? store.cachedUIImage(at: store.thumbFileURL(for: media))
        guard let image = uiImage else {
            sync.showToast("当前图片尚未缓存到本地", isError: true)
            return
        }
        UIImageWriteToSavedPhotosAlbum(image, nil, nil, nil)
        sync.showToast("已保存到系统相册")
        showInfoSheet = false
    }
}

// MARK: - Pinch & Double-Tap Zoomable Page

private struct ZoomableLightboxPage: View {
    let media: PicStackMediaItem
    @ObservedObject var sync: SyncManager

    @State private var uiImage: UIImage? = nil
    @State private var scale: CGFloat = 1.0
    @State private var lastScale: CGFloat = 1.0
    @State private var offset: CGSize = .zero
    @State private var lastOffset: CGSize = .zero

    var body: some View {
        GeometryReader { geo in
            ZStack {
                if let uiImage {
                    Image(uiImage: uiImage)
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .frame(width: geo.size.width, height: geo.size.height)
                        .scaleEffect(scale)
                        .offset(offset)
                        .gesture(
                            MagnificationGesture()
                                .onChanged { value in
                                    scale = min(4.5, max(1.0, lastScale * value))
                                }
                                .onEnded { _ in
                                    lastScale = scale
                                    if scale <= 1.02 {
                                        withAnimation(.spring(response: 0.25)) {
                                            scale = 1.0
                                            lastScale = 1.0
                                            offset = .zero
                                            lastOffset = .zero
                                        }
                                    }
                                }
                        )
                        .simultaneousGesture(
                            scale > 1.05
                                ? DragGesture()
                                    .onChanged { value in
                                        offset = CGSize(
                                            width: lastOffset.width + value.translation.width,
                                            height: lastOffset.height + value.translation.height
                                        )
                                    }
                                    .onEnded { _ in
                                        lastOffset = offset
                                    }
                                : nil
                        )
                        .onTapGesture(count: 2) {
                            withAnimation(.spring(response: 0.28, dampingFraction: 0.85)) {
                                if scale > 1.1 {
                                    scale = 1.0
                                    lastScale = 1.0
                                    offset = .zero
                                    lastOffset = .zero
                                } else {
                                    scale = 2.4
                                    lastScale = 2.4
                                }
                            }
                        }
                } else {
                    ProgressView()
                        .tint(.white)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .task(id: media.id) {
            await loadBestAvailableImage()
        }
    }

    private func loadBestAvailableImage() async {
        let store = LocalLibraryStore.shared

        // 1. Instant local full-res original if already cached
        if let localOrig = store.cachedUIImage(at: store.originalFileURL(for: media)) {
            uiImage = localOrig
            return
        }

        // 2. Instant local 640x960 WebP thumbnail so offline/slow network shows image immediately with ZERO broken icon!
        if let localThumb = store.cachedUIImage(at: store.thumbFileURL(for: media)) {
            uiImage = localThumb
        }

        // 3. Upgrade smoothly to lossless original if Mac is reachable on LAN/Hotspot
        if let fetchedOrig = await sync.fetchOriginalIfOnline(for: media) {
            uiImage = fetchedOrig
        }
    }
}
