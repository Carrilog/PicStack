import SwiftUI

/// Right slide-out Liquid Glass drawer: Tag Cloud + Color Match + Type + Rating + Sort
struct TagFilterDrawerView: View {
    @ObservedObject var sync: SyncManager
    let matchCount: Int
    let onClose: () -> Void

    @State private var tagSearch: String = ""

    private var visibleTags: [PicStackTag] {
        let q = tagSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return sync.tags }
        return sync.tags.filter { $0.name.lowercased().contains(q) }
    }

    var body: some View {
        let p = GlassPalette(theme: sync.theme)

        VStack(spacing: 0) {
            // Drawer Header
            HStack(spacing: 8) {
                Image(systemName: "tag.fill")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(p.accent)
                Text("标签与筛选")
                    .font(.system(size: 14.5, weight: .semibold))
                    .foregroundStyle(p.primaryText)

                Spacer()

                if sync.activeFilterCount > 0 {
                    Button {
                        sync.clearAllFilters()
                    } label: {
                        HStack(spacing: 3) {
                            Image(systemName: "arrow.counterclockwise")
                                .font(.system(size: 11, weight: .semibold))
                            Text("重置")
                                .font(.system(size: 11.5, weight: .medium))
                        }
                        .foregroundStyle(p.mutedText)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 5)
                        .background(Capsule().fill(p.chipBackground))
                    }
                    .buttonStyle(.plain)
                }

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

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // 1. Tag Search + Multi-Select Tag Cloud
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("全部标签 (\(sync.tags.count))")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(p.secondaryText)
                            Spacer()
                            if !sync.filterTagIds.isEmpty {
                                Text("已选 \(sync.filterTagIds.count) 个")
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(p.accent)
                            }
                        }

                        HStack(spacing: 7) {
                            Image(systemName: "magnifyingglass")
                                .font(.system(size: 12.5))
                                .foregroundStyle(p.mutedText)
                            TextField("快速查找标签...", text: $tagSearch)
                                .font(.system(size: 12.5))
                                .foregroundStyle(p.primaryText)
                                .autocorrectionDisabled()
                            if !tagSearch.isEmpty {
                                Button { tagSearch = "" } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.system(size: 12.5))
                                        .foregroundStyle(p.mutedText)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 11)
                        .frame(height: 32)
                        .background(Capsule().fill(p.wellBackground))
                        .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.8))

                        if visibleTags.isEmpty {
                            Text("暂无匹配标签")
                                .font(.system(size: 12))
                                .foregroundStyle(p.mutedText)
                                .frame(maxWidth: .infinity, alignment: .center)
                                .padding(.vertical, 10)
                        } else {
                            FlowWrapLayout(horizontalSpacing: 7, verticalSpacing: 7) {
                                ForEach(visibleTags) { tag in
                                    let active = sync.filterTagIds.contains(tag.id)
                                    Button {
                                        sync.toggleTagFilter(tag.id)
                                    } label: {
                                        HStack(spacing: 5) {
                                            Circle()
                                                .fill(Color(hex: tag.color, fallback: .gray))
                                                .frame(width: 7, height: 7)
                                            Text(tag.name)
                                                .font(.system(size: 12, weight: active ? .semibold : .regular))
                                                .foregroundStyle(active ? p.accent : p.primaryText)
                                            if let c = tag.count, c > 0 {
                                                Text("\(c)")
                                                    .font(.system(size: 10.5).monospacedDigit())
                                                    .foregroundStyle(p.mutedText)
                                            }
                                        }
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(
                                            Capsule().fill(active ? p.accentSoft : p.chipBackground)
                                        )
                                        .overlay(
                                            Capsule().strokeBorder(
                                                active ? p.accent.opacity(0.75) : p.hairline,
                                                lineWidth: active ? 1 : 0.6
                                            )
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    Divider().overlay(p.hairline)

                    // 2. Dominant Color Swatch Filter
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("按主色调搜图")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(p.secondaryText)
                            Spacer()
                            if !sync.filterColor.isEmpty {
                                Button("清除颜色") { sync.filterColor = "" }
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(p.accent)
                            }
                        }

                        FlowWrapLayout(horizontalSpacing: 9, verticalSpacing: 9) {
                            ForEach(ColorMatchHelper.swatches, id: \.self) { hex in
                                let selected = sync.filterColor == hex
                                Button {
                                    sync.filterColor = selected ? "" : hex
                                } label: {
                                    Circle()
                                        .fill(Color(hex: hex))
                                        .frame(width: 24, height: 24)
                                        .overlay(
                                            Circle().strokeBorder(
                                                selected ? p.accent : Color.white.opacity(0.32),
                                                lineWidth: selected ? 2.5 : 1
                                            )
                                        )
                                        .scaleEffect(selected ? 1.15 : 1.0)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    Divider().overlay(p.hairline)

                    // 3. Asset Type Filter
                    VStack(alignment: .leading, spacing: 8) {
                        Text("素材类型")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(p.secondaryText)

                        HStack(spacing: 4) {
                            ForEach(AssetTypeFilter.allCases) { option in
                                let active = sync.filterType == option
                                Button {
                                    sync.filterType = option
                                } label: {
                                    Text(option.rawValue)
                                        .font(.system(size: 12, weight: active ? .semibold : .regular))
                                        .foregroundStyle(active ? p.primaryText : p.mutedText)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 7)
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

                    Divider().overlay(p.hairline)

                    // 4. Minimum Star Rating Filter
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("最低评分")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(p.secondaryText)
                            Spacer()
                            if sync.filterMinRating > 0 {
                                Text("≥ \(sync.filterMinRating) 星")
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(.orange)
                            }
                        }

                        HStack(spacing: 8) {
                            ForEach(1...5, id: \.self) { star in
                                Button {
                                    sync.filterMinRating = sync.filterMinRating == star ? 0 : star
                                } label: {
                                    Image(systemName: star <= sync.filterMinRating ? "star.fill" : "star")
                                        .font(.system(size: 15))
                                        .foregroundStyle(star <= sync.filterMinRating ? Color.orange : p.mutedText)
                                        .frame(width: 34, height: 34)
                                        .background(Circle().fill(p.wellBackground))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    Divider().overlay(p.hairline)

                    // 5. Sort Controls
                    VStack(alignment: .leading, spacing: 8) {
                        Text("排序方式")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(p.secondaryText)

                        HStack(spacing: 8) {
                            Menu {
                                ForEach(SortField.allCases) { field in
                                    Button {
                                        sync.sortField = field
                                    } label: {
                                        if sync.sortField == field {
                                            Label(field.rawValue, systemImage: "checkmark")
                                        } else {
                                            Text(field.rawValue)
                                        }
                                    }
                                }
                            } label: {
                                HStack {
                                    Text(sync.sortField.rawValue)
                                        .font(.system(size: 12.5))
                                        .foregroundStyle(p.primaryText)
                                    Spacer()
                                    Image(systemName: "chevron.up.chevron.down")
                                        .font(.system(size: 11))
                                        .foregroundStyle(p.mutedText)
                                }
                                .padding(.horizontal, 12)
                                .frame(height: 34)
                                .background(Capsule().fill(p.wellBackground))
                                .overlay(Capsule().strokeBorder(p.hairline, lineWidth: 0.7))
                            }

                            Button {
                                sync.sortAscending.toggle()
                            } label: {
                                HStack(spacing: 4) {
                                    Image(systemName: sync.sortAscending ? "arrow.up" : "arrow.down")
                                        .font(.system(size: 11, weight: .semibold))
                                    Text(sync.sortAscending ? "升序" : "降序")
                                        .font(.system(size: 12, weight: .medium))
                                }
                                .foregroundStyle(p.primaryText)
                                .padding(.horizontal, 12)
                                .frame(height: 34)
                                .background(Capsule().fill(p.chipBackground))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(16)
            }

            Divider().overlay(p.hairline)

            // Footer CTA Button
            Button(action: onClose) {
                HStack(spacing: 6) {
                    Image(systemName: "checkmark")
                        .font(.system(size: 12, weight: .bold))
                    Text("查看匹配结果（\(matchCount) 项）")
                        .font(.system(size: 13.5, weight: .semibold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 40)
                .liquidSapphireButton()
            }
            .buttonStyle(.plain)
            .padding(14)
        }
        .liquidGlassPanel(theme: sync.theme, cornerRadius: 24, elevated: true)
    }
}

// MARK: - Native SwiftUI Wrapping Flow Layout (iOS 17+)

struct FlowWrapLayout: Layout {
    var horizontalSpacing: CGFloat = 8
    var verticalSpacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var curX: CGFloat = 0
        var curY: CGFloat = 0
        var rowHeight: CGFloat = 0
        var maxUsedWidth: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if curX > 0 && curX + size.width > maxWidth {
                curX = 0
                curY += rowHeight + verticalSpacing
                rowHeight = 0
            }
            rowHeight = max(rowHeight, size.height)
            curX += size.width + horizontalSpacing
            maxUsedWidth = max(maxUsedWidth, curX - horizontalSpacing)
        }

        return CGSize(
            width: min(maxWidth, maxUsedWidth),
            height: curY + rowHeight
        )
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var curX = bounds.minX
        var curY = bounds.minY
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if curX > bounds.minX && curX + size.width > bounds.maxX {
                curX = bounds.minX
                curY += rowHeight + verticalSpacing
                rowHeight = 0
            }
            subview.place(
                at: CGPoint(x: curX, y: curY),
                proposal: ProposedViewSize(width: size.width, height: size.height)
            )
            rowHeight = max(rowHeight, size.height)
            curX += size.width + horizontalSpacing
        }
    }
}
