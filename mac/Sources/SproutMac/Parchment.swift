import AppKit
import SwiftUI

/// The small rolled-out sheet the town's papers are written on: the day's journal and the residents' board.
enum Paper {
    static func color(_ hex: UInt32) -> Color {
        Color(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    static let ink = color(0x462B20), rust = color(0x883719), rule = color(0xBC803D), alarm = color(0x9B2914), leaf = color(0x48601F)
    fileprivate static let shade = Gradient(stops: [(0xCC843E, 0), (0xF7CF7E, 0.02), (0xFFE69F, 0.06), (0xFFECB4, 0.37), (0xFFEBB0, 0.65),
                                                    (0xFBE099, 0.94), (0xE5AC58, 0.99), (0xC88137, 1)].map { .init(color: color($0.0), location: $0.1) })

    private static let art = Dictionary(uniqueKeysWithValues:
        ["resident", "house", "cargo", "ribbon", "roll"].map { name in
            (name, NSImage(contentsOf: Bundle.module.url(forResource: name, withExtension: "svg", subdirectory: "JournalArt")!)!)
        })

    static func icon(_ name: String, width: CGFloat = 16, height: CGFloat = 16) -> some View {
        Image(nsImage: art[name]!).interpolation(.none).resizable().frame(width: width, height: height).accessibilityHidden(true)
    }

    /// The line under an entry, filled as far as `part`.
    static func dashes(filled part: Double = 0) -> some View {
        Line().stroke(rule.opacity(0.5), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
            .overlay(Line().trim(from: 0, to: part).stroke(part < 1 ? rule : rust, lineWidth: 2)).frame(height: 2)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { $0.move(to: CGPoint(x: 0, y: rect.midY)); $0.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)) }
        }
    }
}

struct Parchment<Content: View>: View {
    let width: CGFloat
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            Paper.icon("roll", width: width, height: 14).zIndex(1)
            VStack(spacing: 0) { content }
                .padding(.horizontal, 9)
                .frame(width: width * 0.87)
                .background(LinearGradient(gradient: Paper.shade, startPoint: .leading, endPoint: .trailing))
                .overlay(HStack { Paper.ink.frame(width: 1); Spacer(); Paper.ink.frame(width: 1) }.allowsHitTesting(false))
                .padding(.vertical, -2)
            Paper.icon("roll", width: width, height: 14).scaleEffect(y: -1).zIndex(1)
        }
        .overlay(alignment: .topLeading) {
            Paper.icon("ribbon", width: 13, height: 25).padding(.leading, width * 0.065 + 7).allowsHitTesting(false)
        }
        .font(.system(size: 12, weight: .medium)).monospacedDigit().foregroundColor(Paper.ink)
        .lineLimit(1).minimumScaleFactor(0.72).fixedSize()
        .shadow(color: .black.opacity(0.28), radius: 2, y: 2)
    }
}
