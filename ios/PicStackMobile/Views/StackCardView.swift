import SwiftUI
import UIKit

/// Offline-first async image view:
/// 1. Reads from LocalLibraryStore (RAM NSCache -> local disk) immediately with zero network wait.
/// 2. If not cached yet and Mac server is configured, downloads & caches to disk transparently.
struct LocalThumbImageView: View {
    let media: PicStackMediaItem
    let serverURL: String
    var contentMode: ContentMode = .fill

    @State private var image: UIImage? = nil

    var body: some View {
        // Lock layout size to the parent's proposed bounds so `.aspectRatio(contentMode: .fill)`
        // never expands past `.aspectRatio(ratio, contentMode: .fit)` when the photo's natural
        // orientation differs from the card container.
        Color.clear
            .overlay {
                if let uiImage = image {
                    Image(uiImage: uiImage)
                        .resizable()
                        .aspectRatio(contentMode: contentMode)
                } else {
                    ZStack {
                        Color.gray.opacity(0.14)
                        Image(systemName: "photo")
                            .font(.system(size: 18, weight: .light))
                            .foregroundStyle(.secondary.opacity(0.5))
                    }
                }
            }
            .clipped()
            .task(id: media.id) {
                await loadThumbnail()
            }
    }

    private func loadThumbnail() async {
        let store = LocalLibraryStore.shared
        let thumbPath = store.thumbFileURL(for: media)
        if let local = store.cachedUIImage(at: thumbPath) {
            image = local
            return
        }
        // Fallback to local original if thumb missing
        if let orig = store.cachedUIImage(at: store.originalFileURL(for: media)) {
            image = orig
            return
        }
        image = nil
        // Try fetching thumbnail from Mac if online
        let base = SyncManager.normalizeServerURL(serverURL)
        guard !base.isEmpty, !media.thumbUrl.isEmpty, let url = URL(string: "\(base)\(media.thumbUrl)") else {
            return
        }
        do {
            let (data, resp) = try await URLSession.shared.data(from: url)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return }
            try? store.saveThumbData(data, for: media)
            if let decoded = UIImage(data: data) {
                image = decoded
            }
        } catch {
            // Offline & uncached
        }
    }
}

/// Physical overlapping photo stack card (signature PicStack aesthetic!)
struct StackCardView: View {
    let asset: PicStackAsset
    let theme: AppAppearanceTheme
    let serverURL: String
    var uniformAspect: Bool = false
    let onTap: () -> Void

    var body: some View {
        let p = GlassPalette(theme: theme)
        let ordered = asset.orderedImages
        let front = ordered.first
        let back1 = ordered.count > 1 ? ordered[1] : nil
        let back2 = ordered.count > 2 ? ordered[2] : nil
        let isGroup = asset.isStackedGroup
        let ratio: CGFloat = uniformAspect ? 0.82 : (front?.aspectRatio ?? 0.78)
        let corner: CGFloat = theme.isGlass ? 13 : 6

        Button(action: onTap) {
            VStack(spacing: 6) {
                // Front Cover Print strictly establishes the card's exact aspect-ratio frame;
                // back stack layers render inside `.background` so they always inherit the exact same bounds.
                Group {
                    if let front {
                        LocalThumbImageView(media: front, serverURL: serverURL)
                    } else {
                        Color.gray.opacity(0.18)
                    }
                }
                .frame(maxWidth: .infinity)
                .aspectRatio(ratio, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: corner, style: .continuous)
                        .strokeBorder(p.cardBorderColor, lineWidth: isGroup ? 1 : 0.75)
                )
                .shadow(color: p.cardShadowColor, radius: isGroup ? 12 : 8, x: 0, y: 5)
                .overlay(alignment: .topTrailing) {
                    if isGroup {
                        HStack(spacing: 3) {
                            Image(systemName: "square.stack.3d.up.fill")
                                .font(.system(size: 9.5, weight: .semibold))
                            Text("\(ordered.count)")
                                .font(.system(size: 10.5, weight: .semibold).monospacedDigit())
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 3.5)
                        .background(
                            Capsule()
                                .fill(Color.black.opacity(0.58))
                                .overlay(
                                    Capsule()
                                        .strokeBorder(Color.white.opacity(0.28), lineWidth: 0.75)
                                )
                        )
                        .padding(7)
                    }
                }
                .background {
                    if isGroup {
                        ZStack {
                            // Back Print Layer 2 (3rd photo peeking out)
                            if let back2 {
                                LocalThumbImageView(media: back2, serverURL: serverURL)
                                    .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: corner, style: .continuous)
                                            .strokeBorder(p.cardBorderColor.opacity(0.65), lineWidth: 0.8)
                                    )
                                    .brightness(theme.isLight ? -0.05 : -0.2)
                                    .scaleEffect(0.965)
                                    .rotationEffect(.degrees(3.8))
                                    .offset(x: 5, y: 2)
                                    .shadow(color: p.cardShadowColor.opacity(0.65), radius: 6, x: 0, y: 3)
                            }

                            // Back Print Layer 1 (2nd photo peeking out)
                            if let back1 {
                                LocalThumbImageView(media: back1, serverURL: serverURL)
                                    .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: corner, style: .continuous)
                                            .strokeBorder(p.cardBorderColor.opacity(0.8), lineWidth: 0.8)
                                    )
                                    .brightness(theme.isLight ? -0.02 : -0.1)
                                    .scaleEffect(0.98)
                                    .rotationEffect(.degrees(-3.1))
                                    .offset(x: -4.5, y: 2)
                                    .shadow(color: p.cardShadowColor.opacity(0.7), radius: 7, x: 0, y: 4)
                            }
                        }
                        .allowsHitTesting(false)
                    }
                }
                .padding(.horizontal, isGroup ? 8 : 0)
                .padding(.top, isGroup ? 4 : 0)
                .padding(.bottom, isGroup ? 6 : 0)
                .contentShape(Rectangle())

                // Minimal Metadata Underneath
                VStack(spacing: 1.5) {
                    Text(asset.title.isEmpty ? "未命名" : asset.title)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(p.primaryText)
                        .lineLimit(1)
                        .truncationMode(.tail)

                    if let front, front.width > 0, front.height > 0 {
                        Text(
                            isGroup
                                ? "\(asset.imageCount) 张组图 · \(front.width)×\(front.height)"
                                : "\(front.width) × \(front.height)"
                        )
                        .font(.system(size: 10.5).monospacedDigit())
                        .foregroundStyle(p.mutedText)
                        .lineLimit(1)
                    } else if isGroup {
                        Text("\(asset.imageCount) 张组图")
                            .font(.system(size: 10.5).monospacedDigit())
                            .foregroundStyle(p.mutedText)
                    }
                }
                .padding(.horizontal, 3)
            }
        }
        .buttonStyle(.plain)
    }
}
