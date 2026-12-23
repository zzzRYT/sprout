import AppKit
import SproutTown
import SwiftUI

/// The day's work on a small parchment over the town. Folded, it still warns about missing homes.
struct WorkJournal: View {
    @ObservedObject var town: TownModel

    private static func color(_ hex: UInt32) -> Color {
        Color(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    private let ink = color(0x462B20), rust = color(0x883719), rule = color(0xBC803D), alarm = color(0x9B2914), leaf = color(0x48601F)
    private static let paper = Gradient(stops: [(0xCC843E, 0), (0xF7CF7E, 0.02), (0xFFE69F, 0.06), (0xFFECB4, 0.37), (0xFFEBB0, 0.65),
                                                (0xFBE099, 0.94), (0xE5AC58, 0.99), (0xC88137, 1)].map { .init(color: color($0.0), location: $0.1) })

    private static let art = Dictionary(uniqueKeysWithValues:
        ["fields", "resident", "house", "cargo", "walk", "bench", "ribbon", "roll"].map { name in
            (name, NSImage(contentsOf: Bundle.module.url(forResource: name, withExtension: "svg", subdirectory: "JournalArt")!)!)
        })

    private func icon(_ name: String, width: CGFloat = 16, height: CGFloat = 16) -> some View {
        Image(nsImage: Self.art[name]!).interpolation(.none).resizable().frame(width: width, height: height).accessibilityHidden(true)
    }

    static func time(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes < 60 ? "\(minutes)분" : "\(minutes / 60)시간 \(minutes % 60)분"
    }

    private func entry(_ title: String, _ count: String, _ image: String, _ effect: Text) -> some View {
        HStack(spacing: 4) {
            Text(title)
            Spacer(minLength: 2)
            Text(count).bold().foregroundColor(rust)
            Text("➜").foregroundColor(rule).accessibilityHidden(true)
            icon(image)
            effect.frame(width: 76, alignment: .leading)
        }
        .frame(height: 20)
        .accessibilityElement(children: .combine)
    }

    private var dashes: some View {
        Line().stroke(rule.opacity(0.5), style: StrokeStyle(lineWidth: 1, dash: [3, 3])).frame(height: 1)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { $0.move(to: CGPoint(x: 0, y: rect.midY)); $0.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)) }
        }
    }

    var body: some View {
        let open = town.journalOpen, today = town.state.journal
        let width: CGFloat = open ? 270 : 220
        let missing = town.state.shortage
        // Rounded down, so the fields never claim to be ripe early.
        let percent = (((today?.ripeness ?? 0) * 1000).rounded(.down) / 10).formatted()
        VStack(spacing: 0) {
            icon("roll", width: width, height: 14).zIndex(1)
            VStack(spacing: 0) {
                Button { town.journalOpen.toggle() } label: {
                    HStack(spacing: 6) {
                        Text(open || missing == 0 ? "오늘의 작업 일지" : "작업 일지").font(.custom("AppleMyungjo", size: 14)).bold()
                        if missing > 0 {
                            HStack(spacing: 2) {
                                Image(systemName: "exclamationmark.triangle.fill").accessibilityHidden(true)
                                Text("주택 \(missing)채 부족").bold()
                            }
                            .foregroundColor(alarm)
                        }
                        Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption.bold()).foregroundColor(rust)
                    }
                    .padding(.leading, 16).frame(maxWidth: .infinity).frame(height: 26).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityHint(open ? "일지 접기" : "일지 펼치기")
                if open {
                    rule.frame(height: 2)
                    entry("업무 시간", Self.time(today?.seconds ?? 0), "fields", Text("논밭 ") + Text(percent + "%").bold().foregroundColor(leaf))
                    dashes
                    entry("쓰레기 버리기", town.trashUnavailable ? "–" : "\(today?.trash ?? 0)개", "resident",
                          Text(town.trashUnavailable ? "권한 없음" : "주민 +\(today?.trash ?? 0)명"))
                    dashes
                    entry("캡처", "\(today?.captures ?? 0)회", "house", Text("건물 짓기"))
                    dashes
                    entry("복사·붙여넣기", "\(today?.materials ?? 0)회", "cargo", Text("남은 자재 \(town.state.materials)개"))
                    dashes
                    entry("앱 전환", "\(today?.switches ?? 0)회", "walk", Text("주민 이동"))
                    dashes
                    entry("자리 비움", Self.time(today?.rest ?? 0), "bench", Text("벤치에서 휴식"))
                    rule.frame(height: 2)
                    HStack(spacing: 5) {
                        icon("resident")
                        Text("주민 ") + Text("\(town.state.population)명").bold().foregroundColor(rust)
                        Text("│").foregroundColor(rule).padding(.horizontal, 6).accessibilityHidden(true)
                        icon("house")
                        Text("주택 ") + Text("\(town.state.homes)채").bold().foregroundColor(rust)
                    }
                    .frame(height: 25)
                    if !town.tracked {
                        Text("활동 감지가 꺼져 있어요").font(.system(size: 11)).foregroundColor(rust).padding(.bottom, 4)
                    }
                }
            }
            .padding(.horizontal, 9)
            .frame(width: width * 0.87)
            .background(LinearGradient(gradient: Self.paper, startPoint: .leading, endPoint: .trailing))
            .overlay(HStack { ink.frame(width: 1); Spacer(); ink.frame(width: 1) })
            .padding(.vertical, -2)
            icon("roll", width: width, height: 14).scaleEffect(y: -1).zIndex(1)
        }
        .overlay(alignment: .topLeading) {
            icon("ribbon", width: 13, height: 25).padding(.leading, width * 0.065 + 7).allowsHitTesting(false)
        }
        .font(.system(size: 12, weight: .medium)).monospacedDigit().foregroundColor(ink)
        .lineLimit(1).minimumScaleFactor(0.72).fixedSize()
        .shadow(color: .black.opacity(0.28), radius: 2, y: 2)
    }
}
