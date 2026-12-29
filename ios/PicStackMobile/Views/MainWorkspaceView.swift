import SwiftUI

struct MainWorkspaceView: View {
    @ObservedObject var sync: SyncManager

    @State private var showLeftDrawer = false
    @State private var showRightDrawer = false
    @State private var showSyncSheet = false

    var body: some View {
        let p = GlassPalette(theme: sync.theme)
        let items = sync.filteredAssets

        GeometryReader { geo in
            let width = geo.size.width
            let isIPad = width >= 740
            let drawerWidth: CGFloat = isIPad ? 320 : min(width * 0.84, 300)
            let columnCount: Int = width >= 1100 ? 5 : width >= 820 ? 4 : width >= 560 ? 3 : 2

            ZStack {
                LiquidGlassBackdrop(theme: sync.theme)

                // Full-bleed Gallery Viewport (scrolls seamlessly behind floating Liquid Glass header & bottom bar!)
                Group {
                    if sync.assets.isEmpty {
                        emptyOnboardingView(palette: p)
                    } else if items.isEmpty {
                        emptyFilterResultView(palette: p)
                    } else {
                        ScrollView {
                            galleryGrid(items: items, columnCount: columnCount)
                                .padding(.horizontal, isIPad ? 20 : 12)
                                .padding(.top, topContentInset)
                                .padding(.bottom, 96)
                        }
                        .scrollDismissesKeyboard(.interactively)
                    }
                }
                .contentShape(Rectangle())
                .simultaneousGesture(edgeSwipeGesture(screenWidth: width))

                // Floating Liquid Glass Top Header + Search Bar + Active Filter Pills
                VStack(spacing: 0) {
                    floatingTopBar(palette: p)
                        .padding(.horizontal, isIPad ? 18 : 10)
                        .padding(.top, 6)
                    Spacer()
                }

                // Floating iOS 26 Liquid Glass Bottom Navigation Capsule
                VStack {
                    Spacer()
                    floatingBottomDock(palette: p)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 8)
                }

                // Toast Pill
                if let toast = sync.toastMessage {
                    VStack {
                        Spacer()
                        HStack(spacing: 7) {
                            Circle()
                                .fill(sync.toastIsError ? Color.red : Color.green)
                                .frame(width: 7, height: 7)
                            Text(toast)
                                .font(.system(size: 12.5, weight: .medium))
                                .foregroundStyle(sync.toastIsError ? .white : p.primaryText)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 9)
                        .background {
                            if sync.toastIsError {
                                Capsule().fill(Color.red.opacity(0.88))
                            }
                        }
                        .modifier(ConditionalGlassCapsule(active: !sync.toastIsError, theme: sync.theme))
                        .padding(.bottom, 78)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                    .allowsHitTesting(false)
                }

                // Dimmed Scrim for Drawers
                if showLeftDrawer || showRightDrawer {
                    Color.black.opacity(sync.theme.isLight ? 0.24 : 0.45)
                        .ignoresSafeArea()
                        .onTapGesture {
                            withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                                showLeftDrawer = false
                                showRightDrawer = false
                            }
                        }
                        .transition(.opacity)
                }

                // Left Slide-Out Folder Drawer
                HStack(spacing: 0) {
                    FolderDrawerView(sync: sync) {
                        withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
                            showLeftDrawer = false
                        }
                    }
                    .frame(width: drawerWidth)
                    .padding(.leading, 10)
                    .padding(.vertical, 8)
                    .offset(x: showLeftDrawer ? 0 : -(drawerWidth + 32))
                    .gesture(
                        DragGesture(minimumDistance: 20)
                            .onEnded { value in
                                if value.translation.width < -50 {
                                    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
                                        showLeftDrawer = false
                                    }
                                }
                            }
                    )
                    Spacer()
                }
                .allowsHitTesting(showLeftDrawer)

                // Right Slide-Out Tag & Multi-Filter Drawer
                HStack(spacing: 0) {
                    Spacer()
                    TagFilterDrawerView(sync: sync, matchCount: items.count) {
                        withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
                            showRightDrawer = false
                        }
                    }
                    .frame(width: drawerWidth)
                    .padding(.trailing, 10)
                    .padding(.vertical, 8)
                    .offset(x: showRightDrawer ? 0 : (drawerWidth + 32))
                    .gesture(
                        DragGesture(minimumDistance: 20)
                            .onEnded { value in
                                if value.translation.width > 50 {
                                    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
                                        showRightDrawer = false
                                    }
                                }
                            }
                    )
                }
                .allowsHitTesting(showRightDrawer)
            }
        }
        .sheet(isPresented: $showSyncSheet) {
            SyncSheetView(sync: sync)
                .preferredColorScheme(sync.theme.preferredColorScheme)
        }
        .fullScreenCover(item: $sync.selectedAssetForLightbox) { asset in
            GroupLightboxView(
                sync: sync,
                asset: asset,
                initialIndex: sync.lightboxInitialIndex
            )
            .preferredColorScheme(sync.theme.preferredColorScheme)
        }
    }

    private var topContentInset: CGFloat {
        let hasChips = sync.activeFilterCount > 0 || sync.activeFolderId != nil
        return hasChips ? 142 : 108
    }

    // MARK: - Floating Liquid Glass Top Header

    private func floatingTopBar(palette p: GlassPalette) -> some View {
        VStack(spacing: 9) {
            HStack(spacing: 8) {
                // Left Drawer Trigger (Folders)
                Button {
                    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        showRightDrawer = false
                        showLeftDrawer.toggle()
                    }
                } label: {
                    Image(systemName: "sidebar.left")
                        .font(.system(size: 16, weight: .medium))
                        .foregroundStyle(sync.activeFolderId != nil ? p.accent : p.primaryText)
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(p.chipBackground))
                }
                .buttonStyle(.plain)

                // Active Folder / View Title + Offline Pill
                HStack(spacing: 6) {
                    Text(sync.currentHeaderTitle)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(p.primaryText)
                        .lineLimit(1)

                    if !sync.isConnectedToMac && !sync.assets.isEmpty {
                        Text("离线")
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(.orange)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(Color.orange.opacity(0.18)))
                    }
                }

                Spacer()

                // Waterfall / Grid Toggle
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        sync.layoutMode = sync.layoutMode == .waterfall ? .grid : .waterfall
                    }
                } label: {
                    Image(systemName: sync.layoutMode == .waterfall ? "square.grid.2x2" : "rectangle.grid.2x2")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(p.secondaryText)
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(p.chipBackground))
                }
                .buttonStyle(.plain)

                // Theme Quick Cycle
                Button {
                    let all = AppAppearanceTheme.allCases
                    if let idx = all.firstIndex(of: sync.theme) {
                        withAnimation(.easeInOut(duration: 0.22)) {
                            sync.theme = all[(idx + 1) % all.count]
                        }
                    }
                } label: {
                    Image(systemName: sync.theme.systemImage)
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(sync.theme == .glassDark ? p.accent : p.secondaryText)
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(p.chipBackground))
                }
                .buttonStyle(.plain)

                // Right Drawer Trigger (Tags & Multi-Filters)
                Button {
                    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        showLeftDrawer = false
                        showRightDrawer.toggle()
                    }
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "sidebar.right")
                            .font(.system(size: 15, weight: .medium))
                        Text("标签")
                            .font(.system(size: 12, weight: .medium))
                        if sync.activeFilterCount > 0 {
                            Text("\(sync.activeFilterCount)")
                                .font(.system(size: 10.5, weight: .bold).monospacedDigit())
                                .foregroundStyle(.white)
                                .padding(.horizontal, 5)
                                .padding(.vertical, 1.5)
                                .background(Capsule().fill(p.accent))
                        }
                    }
                    .foregroundStyle(sync.activeFilterCount > 0 ? p.accent : p.primaryText)
                    .padding(.horizontal, 10)
                    .frame(height: 34)
                    .background(Capsule().fill(sync.activeFilterCount > 0 ? p.accentSoft : p.chipBackground))
                }
                .buttonStyle(.plain)
            }

            // Search Pill
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 13.5))
                    .foregroundStyle(p.mutedText)
                TextField("搜索标题、文案注释、标签、作者...", text: $sync.searchQuery)
                    .font(.system(size: 13))
                    .foregroundStyle(p.primaryText)
                    .autocorrectionDisabled()
                if !sync.searchQuery.isEmpty {
                    Button { sync.searchQuery = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 14))
                            .foregroundStyle(p.mutedText)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 12)
            .frame(height: 35)
            .background(Capsule().fill(p.wellBackground))
            .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))

            // Active Filter Chips Strip
            if sync.activeFilterCount > 0 || sync.activeFolderId != nil {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        if let fid = sync.activeFolderId,
                           let folder = sync.folders.first(where: { $0.id == fid }) {
                            removableChip(
                                title: folder.name,
                                icon: "folder.fill",
                                tint: folder.color.isEmpty ? p.accent : Color(hex: folder.color),
                                palette: p
                            ) {
                                sync.selectFolder(nil)
                            }
                        }

                        if sync.filterType != .all {
                            removableChip(title: sync.filterType.rawValue, palette: p) {
                                sync.filterType = .all
                            }
                        }

                        if !sync.filterColor.isEmpty {
                            Button { sync.filterColor = "" } label: {
                                HStack(spacing: 5) {
                                    Circle()
                                        .fill(Color(hex: sync.filterColor))
                                        .frame(width: 10, height: 10)
                                    Text("同色调")
                                        .font(.system(size: 11, weight: .medium))
                                        .foregroundStyle(p.primaryText)
                                    Image(systemName: "xmark")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(p.mutedText)
                                }
                                .padding(.horizontal, 9)
                                .padding(.vertical, 4)
                                .background(Capsule().fill(p.chipBackground))
                            }
                            .buttonStyle(.plain)
                        }

                        if sync.filterMinRating > 0 {
                            removableChip(
                                title: "≥ \(sync.filterMinRating) 星",
                                icon: "star.fill",
                                tint: .orange,
                                palette: p
                            ) {
                                sync.filterMinRating = 0
                            }
                        }

                        ForEach(Array(sync.filterTagIds), id: \.self) { tid in
                            if let tag = sync.tags.first(where: { $0.id == tid }) {
                                removableChip(
                                    title: tag.name,
                                    dotColor: Color(hex: tag.color, fallback: .gray),
                                    accentStyle: true,
                                    palette: p
                                ) {
                                    sync.toggleTagFilter(tid)
                                }
                            }
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .liquidGlassPanel(theme: sync.theme, cornerRadius: 22)
    }

    private func removableChip(
        title: String,
        icon: String? = nil,
        tint: Color? = nil,
        dotColor: Color? = nil,
        accentStyle: Bool = false,
        palette p: GlassPalette,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                if let icon {
                    Image(systemName: icon)
                        .font(.system(size: 10))
                        .foregroundStyle(tint ?? p.accent)
                }
                if let dotColor {
                    Circle().fill(dotColor).frame(width: 6, height: 6)
                }
                Text(title)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(accentStyle ? p.accent : p.primaryText)
                Image(systemName: "xmark")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(p.mutedText)
            }
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(Capsule().fill(accentStyle ? p.accentSoft : p.chipBackground))
            .overlay(
                Capsule().strokeBorder(accentStyle ? p.accent.opacity(0.6) : .clear, lineWidth: 0.8)
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Floating iOS 26 Liquid Glass Bottom Dock

    private func floatingBottomDock(palette p: GlassPalette) -> some View {
        HStack(spacing: 4) {
            dockButton(
                title: "图库",
                icon: "photo.on.rectangle.angled",
                active: sync.activeFolderId == nil && sync.activeView == .all,
                palette: p
            ) {
                sync.selectSmartView(.all)
            }

            dockButton(
                title: "组图",
                icon: "square.stack.3d.up",
                active: sync.activeFolderId == nil && sync.activeView == .groups,
                palette: p
            ) {
                sync.selectSmartView(.groups)
            }

            dockButton(
                title: "随机",
                icon: "shuffle",
                active: sync.activeFolderId == nil && sync.activeView == .random,
                palette: p
            ) {
                sync.selectSmartView(.random)
            }

            dockButton(
                title: sync.isSyncing ? "同步中" : "同步",
                icon: sync.isSyncing ? "arrow.triangle.2.circlepath" : "qrcode.viewfinder",
                active: showSyncSheet,
                badgeDot: sync.isConnectedToMac ? .green : (sync.cachedThumbCount > 0 ? .blue : .orange),
                palette: p
            ) {
                showSyncSheet = true
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .frame(maxWidth: 380)
        .liquidGlassCapsule(theme: sync.theme, elevated: true)
    }

    private func dockButton(
        title: String,
        icon: String,
        active: Bool,
        badgeDot: Color? = nil,
        palette p: GlassPalette,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 3) {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: icon)
                        .font(.system(size: 17, weight: active ? .semibold : .regular))
                    if let badgeDot {
                        Circle()
                            .fill(badgeDot)
                            .frame(width: 6, height: 6)
                            .offset(x: 5, y: -2)
                    }
                }
                Text(title)
                    .font(.system(size: 10, weight: active ? .semibold : .regular))
            }
            .foregroundStyle(active ? p.accent : p.secondaryText)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background {
                if active {
                    Capsule().fill(p.activeItemFill)
                }
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Balanced Waterfall / Uniform Grid

    @ViewBuilder
    private func galleryGrid(items: [PicStackAsset], columnCount: Int) -> some View {
        if sync.layoutMode == .grid {
            let columns = Array(repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: columnCount)
            LazyVGrid(columns: columns, spacing: 18) {
                ForEach(items) { asset in
                    StackCardView(
                        asset: asset,
                        theme: sync.theme,
                        serverURL: sync.serverURL,
                        uniformAspect: true
                    ) {
                        sync.openAsset(asset, imageIndex: 0)
                    }
                }
            }
        } else {
            let buckets = distributeMasonry(items: items, columns: columnCount)
            HStack(alignment: .top, spacing: 13) {
                ForEach(0..<buckets.count, id: \.self) { colIdx in
                    LazyVStack(spacing: 18) {
                        ForEach(buckets[colIdx]) { asset in
                            StackCardView(
                                asset: asset,
                                theme: sync.theme,
                                serverURL: sync.serverURL,
                                uniformAspect: false
                            ) {
                                sync.openAsset(asset, imageIndex: 0)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private func distributeMasonry(items: [PicStackAsset], columns: Int) -> [[PicStackAsset]] {
        let count = max(2, columns)
        var cols = Array(repeating: [PicStackAsset](), count: count)
        var heights = Array(repeating: CGFloat(0), count: count)

        for asset in items {
            var minIdx = 0
            for i in 1..<count where heights[i] < heights[minIdx] {
                minIdx = i
            }
            cols[minIdx].append(asset)
            let ratio = asset.coverMedia?.aspectRatio ?? 0.78
            heights[minIdx] += (1.0 / ratio) + 0.36
        }
        return cols
    }

    // MARK: - Screen-Edge Swipe Gestures (Left Edge -> Folders, Right Edge -> Tags)

    private func edgeSwipeGesture(screenWidth: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 24, coordinateSpace: .global)
            .onEnded { value in
                let dx = value.translation.width
                let dy = value.translation.height
                guard abs(dx) > 48, abs(dx) > abs(dy) * 1.4 else { return }

                if value.startLocation.x <= 32 && dx > 0 {
                    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        showRightDrawer = false
                        showLeftDrawer = true
                    }
                } else if value.startLocation.x >= screenWidth - 32 && dx < 0 {
                    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
                        showLeftDrawer = false
                        showRightDrawer = true
                    }
                }
            }
    }

    // MARK: - Empty States

    private func emptyOnboardingView(palette p: GlassPalette) -> some View {
        VStack(spacing: 16) {
            ZStack {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(p.chipBackground)
                    .frame(width: 68, height: 82)
                    .rotationEffect(.degrees(8))
                    .offset(x: 8, y: 2)
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(p.chipBackground)
                    .frame(width: 68, height: 82)
                    .rotationEffect(.degrees(-7))
                    .offset(x: -8, y: 2)
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(p.panelTint)
                    .frame(width: 68, height: 82)
                    .overlay(
                        Image(systemName: "square.stack.3d.up.fill")
                            .font(.system(size: 26))
                            .foregroundStyle(p.accent)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .strokeBorder(p.rimGradient, lineWidth: 1)
                    )
            }
            .padding(.bottom, 6)

            Text("同步电脑端 PicStack 图库")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(p.primaryText)

            Text("在家连 Wi-Fi 或手机开热点连 Mac，扫码一键将全部叠图组图、文件夹与标签同步到本机，出门彻底离线也能流畅搜索看图。")
                .font(.system(size: 13))
                .foregroundStyle(p.mutedText)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 300)

            Button {
                showSyncSheet = true
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "qrcode.viewfinder")
                        .font(.system(size: 15, weight: .semibold))
                    Text("扫码连接电脑并同步")
                        .font(.system(size: 14, weight: .semibold))
                }
                .padding(.horizontal, 24)
                .frame(height: 44)
                .liquidSapphireButton()
            }
            .buttonStyle(.plain)
            .padding(.top, 6)
        }
        .padding(.horizontal, 28)
    }

    private func emptyFilterResultView(palette p: GlassPalette) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 28, weight: .light))
                .foregroundStyle(p.mutedText)
            Text("没有匹配当前筛选条件的素材")
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(p.primaryText)
            Button {
                sync.clearAllFilters()
                sync.selectFolder(nil)
            } label: {
                Text("重置全部筛选")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(p.accent)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(p.accentSoft))
            }
            .buttonStyle(.plain)
        }
        .padding()
    }
}

private struct ConditionalGlassCapsule: ViewModifier {
    let active: Bool
    let theme: AppAppearanceTheme

    func body(content: Content) -> some View {
        if active {
            content.liquidGlassCapsule(theme: theme, elevated: true)
        } else {
            content
        }
    }
}
