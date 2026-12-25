import AppKit
import SproutTown
import SwiftUI

/// The day's work on a small parchment over the town. Folded, it still warns about missing homes.
struct WorkJournal: View {
    @ObservedObject var town: TownModel

    static func time(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes < 60 ? "\(minutes)분" : "\(minutes / 60)시간 \(minutes % 60)분"
    }

    private func entry(_ title: String, _ count: String, _ image: String, _ effect: Text) -> some View {
        HStack(spacing: 4) {
            Text(title)
            Spacer(minLength: 2)
            Text(count).bold().foregroundColor(Paper.rust)
            Text("➜").foregroundColor(Paper.rule).accessibilityHidden(true)
            Paper.icon(image)
            effect.frame(width: 76, alignment: .leading)
        }
        .frame(height: 20)
        .accessibilityElement(children: .combine)
    }

    var body: some View {
        let open = town.journalOpen, today = town.state.journal
        let width: CGFloat = open ? 270 : 220
        let missing = town.state.shortage
        // Rounded down, so the fields never claim to be ripe early.
        let percent = (((today?.ripeness ?? 0) * 1000).rounded(.down) / 10).formatted()
        Parchment(width: width) {
            Button { town.journalOpen.toggle() } label: {
                HStack(spacing: 6) {
                    Text(open || missing == 0 ? "오늘의 작업 일지" : "작업 일지").font(.custom("AppleMyungjo", size: 14)).bold()
                    if missing > 0 {
                        HStack(spacing: 2) {
                            Image(systemName: "exclamationmark.triangle.fill").accessibilityHidden(true)
                            Text("주택 \(missing)채 부족").bold()
                        }
                        .foregroundColor(Paper.alarm)
                    }
                    Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption.bold()).foregroundColor(Paper.rust)
                }
                .padding(.leading, 16).frame(maxWidth: .infinity).frame(height: 26).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint(open ? "일지 접기" : "일지 펼치기")
            if open {
                Paper.rule.frame(height: 2)
                entry("업무 시간", Self.time(today?.seconds ?? 0), "fields", Text("논밭 ") + Text(percent + "%").bold().foregroundColor(Paper.leaf))
                Paper.dashes
                entry("쓰레기 버리기", town.trashUnavailable ? "–" : "\(today?.trash ?? 0)개", "resident",
                      Text(town.trashUnavailable ? "권한 없음" : "주민 +\(today?.trash ?? 0)명"))
                Paper.dashes
                entry("캡처", "\(today?.captures ?? 0)회", "house", Text("건물 짓기"))
                Paper.dashes
                entry("복사·붙여넣기", "\(today?.materials ?? 0)회", "cargo", Text("남은 자재 \(town.state.materials)개"))
                Paper.dashes
                entry("마을 돕기", "\(today?.helped ?? 0)번", "resident", Text("고마움 \(town.state.board.thanks)"))
                Paper.dashes
                entry("앱 전환", "\(today?.switches ?? 0)회", "walk", Text("주민 이동"))
                Paper.dashes
                entry("자리 비움", Self.time(today?.rest ?? 0), "bench", Text("벤치에서 휴식"))
                Paper.rule.frame(height: 2)
                HStack(spacing: 5) {
                    Paper.icon("resident")
                    Text("주민 ") + Text("\(town.state.population)명").bold().foregroundColor(Paper.rust)
                    Text("│").foregroundColor(Paper.rule).padding(.horizontal, 6).accessibilityHidden(true)
                    Paper.icon("house")
                    Text("주택 ") + Text("\(town.state.homes)채").bold().foregroundColor(Paper.rust)
                }
                .frame(height: 25)
                if !town.tracked {
                    Text("활동 감지가 꺼져 있어요").font(.system(size: 11)).foregroundColor(Paper.rust).padding(.bottom, 4)
                }
            }
        }
    }
}
