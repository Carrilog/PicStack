import SwiftUI

// MARK: - Hex Color Extension

extension Color {
    init(hex: String, fallback: Color = .gray) {
        let cleaned = hex
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "#", with: "")
        guard cleaned.count == 6, let value = UInt64(cleaned, radix: 16) else {
            self = fallback
            return
        }
        let r = Double((value >> 16) & 0xFF) / 255.0
        let g = Double((value >> 8) & 0xFF) / 255.0
        let b = Double(value & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }
}

// MARK: - Semantic Liquid Glass Palette

struct GlassPalette {
    let theme: AppAppearanceTheme

    var rootBackground: Color {
        switch theme {
        case .glassDark: return Color(red: 0.04, green: 0.052, blue: 0.078)
        case .glassLight: return Color(red: 0.925, green: 0.945, blue: 0.975)
        case .classicDark: return Color(red: 0.078, green: 0.082, blue: 0.09)
        }
    }

    var primaryText: Color {
        theme.isLight ? Color(red: 0.08, green: 0.1, blue: 0.15) : Color(red: 0.95, green: 0.96, blue: 0.98)
    }

    var secondaryText: Color {
        theme.isLight ? Color(red: 0.14, green: 0.18, blue: 0.27).opacity(0.76) : Color(red: 0.88, green: 0.91, blue: 0.96).opacity(0.74)
    }

    var mutedText: Color {
        theme.isLight ? Color(red: 0.16, green: 0.22, blue: 0.34).opacity(0.54) : Color(red: 0.74, green: 0.79, blue: 0.88).opacity(0.54)
    }

    var accent: Color {
        theme.isLight ? Color(red: 0.0, green: 0.48, blue: 1.0) : Color(red: 0.04, green: 0.52, blue: 1.0)
    }

    var accentSoft: Color {
        accent.opacity(theme.isLight ? 0.15 : 0.22)
    }

    var wellBackground: Color {
        switch theme {
        case .glassDark: return Color.black.opacity(0.32)
        case .glassLight: return Color.black.opacity(0.05)
        case .classicDark: return Color(red: 0.08, green: 0.085, blue: 0.1)
        }
    }

    var chipBackground: Color {
        switch theme {
        case .glassDark: return Color.white.opacity(0.085)
        case .glassLight: return Color.black.opacity(0.06)
        case .classicDark: return Color.white.opacity(0.07)
        }
    }

    var hairline: Color {
        theme.isLight ? Color.black.opacity(0.09) : Color.white.opacity(0.09)
    }

    var panelTint: Color {
        switch theme {
        case .glassDark: return Color(red: 0.11, green: 0.13, blue: 0.18).opacity(0.56)
        case .glassLight: return Color.white.opacity(0.68)
        case .classicDark: return Color(red: 0.11, green: 0.115, blue: 0.128)
        }
    }

    var popoverTint: Color {
        switch theme {
        case .glassDark: return Color(red: 0.1, green: 0.12, blue: 0.17).opacity(0.78)
        case .glassLight: return Color.white.opacity(0.84)
        case .classicDark: return Color(red: 0.125, green: 0.13, blue: 0.145)
        }
    }

    var rimGradient: LinearGradient {
        if theme.isLight {
            return LinearGradient(
                colors: [
                    Color.white.opacity(0.96),
                    Color.white.opacity(0.45),
                    Color.black.opacity(0.08),
                    Color.white.opacity(0.82),
                ],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        } else if theme == .glassDark {
            return LinearGradient(
                colors: [
                    Color.white.opacity(0.42),
                    Color.white.opacity(0.12),
                    Color.white.opacity(0.03),
                    Color(red: 0.68, green: 0.84, blue: 1.0).opacity(0.24),
                ],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        } else {
            return LinearGradient(
                colors: [Color.white.opacity(0.09), Color.white.opacity(0.09)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        }
    }

    var activeItemFill: AnyShapeStyle {
        if theme.isLight {
            return AnyShapeStyle(Color.white.opacity(0.92))
        } else if theme == .glassDark {
            return AnyShapeStyle(
                LinearGradient(
                    colors: [Color.white.opacity(0.2), Color.white.opacity(0.11)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
        } else {
            return AnyShapeStyle(Color.white.opacity(0.11))
        }
    }

    var cardShadowColor: Color {
        theme.isLight ? Color.black.opacity(0.14) : Color.black.opacity(0.52)
    }

    var cardBorderColor: Color {
        theme.isLight ? Color.white.opacity(0.9) : Color.white.opacity(theme.isGlass ? 0.18 : 0.1)
    }
}

// MARK: - Reusable Liquid Glass View Modifiers

struct LiquidGlassSurfaceModifier<S: InsettableShape>: ViewModifier {
    let theme: AppAppearanceTheme
    let shape: S
    let elevated: Bool

    func body(content: Content) -> some View {
        let p = GlassPalette(theme: theme)
        let material: Material = elevated ? .regularMaterial : .ultraThinMaterial
        if theme.isGlass {
            content
                .background {
                    shape
                        .fill(material)
                        .overlay(shape.fill(elevated ? p.popoverTint : p.panelTint))
                }
                .overlay(
                    shape
                        .strokeBorder(p.rimGradient, lineWidth: 1)
                )
                .shadow(
                    color: Color.black.opacity(theme.isLight ? 0.14 : 0.5),
                    radius: elevated ? 22 : 14,
                    x: 0,
                    y: elevated ? 10 : 6
                )
        } else {
            content
                .background(shape.fill(elevated ? p.popoverTint : p.panelTint))
                .overlay(shape.strokeBorder(p.hairline, lineWidth: 1))
        }
    }
}

extension View {
    func liquidGlassPanel(theme: AppAppearanceTheme, cornerRadius: CGFloat = 22, elevated: Bool = false) -> some View {
        modifier(
            LiquidGlassSurfaceModifier(
                theme: theme,
                shape: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous),
                elevated: elevated
            )
        )
    }

    func liquidGlassCapsule(theme: AppAppearanceTheme, elevated: Bool = false) -> some View {
        modifier(
            LiquidGlassSurfaceModifier(
                theme: theme,
                shape: Capsule(),
                elevated: elevated
            )
        )
    }

    func liquidSapphireButton(cornerRadius: CGFloat = 999) -> some View {
        self
            .foregroundStyle(.white)
            .background(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(
                        LinearGradient(
                            colors: [
                                Color(red: 0.18, green: 0.61, blue: 1.0),
                                Color(red: 0.04, green: 0.51, blue: 1.0),
                                Color(red: 0.0, green: 0.43, blue: 0.91),
                            ],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                            .strokeBorder(Color.white.opacity(0.38), lineWidth: 0.8)
                    )
                    .shadow(color: Color(red: 0.04, green: 0.52, blue: 1.0).opacity(0.42), radius: 10, x: 0, y: 4)
            )
    }
}

// MARK: - Ambient Atmospheric Backdrop

struct LiquidGlassBackdrop: View {
    let theme: AppAppearanceTheme

    var body: some View {
        let p = GlassPalette(theme: theme)
        ZStack {
            p.rootBackground
            if theme.isGlass {
                RadialGradient(
                    colors: [
                        Color(red: 0.22, green: 0.52, blue: 1.0).opacity(theme.isLight ? 0.2 : 0.16),
                        .clear,
                    ],
                    center: .topLeading,
                    startRadius: 10,
                    endRadius: 420
                )
                RadialGradient(
                    colors: [
                        Color(red: 0.54, green: 0.38, blue: 1.0).opacity(theme.isLight ? 0.15 : 0.12),
                        .clear,
                    ],
                    center: .topTrailing,
                    startRadius: 10,
                    endRadius: 380
                )
                RadialGradient(
                    colors: [
                        Color(red: 0.16, green: 0.72, blue: 0.84).opacity(theme.isLight ? 0.13 : 0.1),
                        .clear,
                    ],
                    center: .bottom,
                    startRadius: 10,
                    endRadius: 440
                )
            }
        }
        .ignoresSafeArea()
    }
}
