import AppKit
import SproutTown
import SwiftUI

/// The day's work on a small parchment over the town: what was done, what the town sees more of for it, and why it builds
/// what it builds.
struct WorkJournal: View {
    @ObservedObject var town: TownModel
    /// Behind the desktop icons most clicks go elsewhere, so nothing there asks for one.
    var onDesktop = false

    static func time(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes < 60 ? "\(minutes)분" : "\(minutes / 60)시간 \(minutes % 60)분"
    }

    private func entry(_ habit: Habit) -> some View {
        let amount = town.status.today.amount(of: habit), today = habit.isTime ? Self.time(amount) : "\(Int(amount))번"
        let progress = town.status.progress(of: habit), unit: Double = habit.isTime ? 60 : 1
        // It is full only once it decides.
        let now = Int(progress.now / unit + 0.001), need = progress.need > 0 ? "\(Int((progress.need / unit - 0.001).rounded(.up)))\(habit.isTime ? "분" : "번")" : "–"
        return line(Text(habit.title), Text("\(now)").bold().foregroundColor(Paper.rust) + Text(" / \(need)"), Text(today).bold().foregroundColor(Paper.rust), Text(town.village.leads(habit)))
            .frame(height: 20)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(habit.title), 현재 \(now), 필요 \(need), 오늘 누적 \(today), \(town.village.leads(habit))")
    }

    private func line(_ title: Text, _ progress: Text, _ today: Text, _ leads: Text) -> some View {
        HStack(spacing: 5) {
            title.frame(width: 48, alignment: .leading)
            progress.frame(width: 68, alignment: .trailing)
            Text("│").foregroundColor(Paper.rule)
            today.frame(width: 58, alignment: .trailing)
            Text("➜").foregroundColor(Paper.rule)
            leads.frame(width: 104, alignment: .leading)
        }
    }

    private func remark(_ text: String) -> some View {
        Text(text).font(.system(size: 11)).lineLimit(2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.bottom, 3)
    }

    var body: some View {
        let open = town.journalOpen, status = town.status
        Parchment(width: open ? 380 : 220) {
            Button { town.journalOpen.toggle() } label: {
                HStack(spacing: 6) {
                    Text("오늘의 작업 일지").font(.custom("AppleMyungjo", size: 14)).bold()
                    Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption.bold()).foregroundColor(Paper.rust)
                }
                .padding(.leading, 16).frame(maxWidth: .infinity).frame(height: 26).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint(open ? "일지 접기" : "일지 펼치기")
            if open {
                Paper.rule.frame(height: 2)
                line(Text("한 일"), Text("현재 / 필요"), Text("오늘 누적"), Text("짓는 것")).font(.system(size: 10)).frame(height: 16).accessibilityHidden(true)
                Paper.dashes
                ForEach(Habit.allCases, id: \.self) { habit in
                    entry(habit)
                    Paper.dashes
                }
                if !status.next.isEmpty {
                    remark("필요한 만큼 먼저 채운 일이 다음 건물을 정하고 다시 0부터 쌓여요").padding(.top, 5)
                    (Text("다음 집 ") + Text(status.next).bold().foregroundColor(Paper.rust)).frame(height: 18)
                }
                Paper.rule.frame(height: 2).padding(.top, 3)
                HStack(spacing: 5) {
                    Paper.icon("house")
                    Text("오늘 ") + Text("\(status.today.built)채").bold().foregroundColor(Paper.rust) + Text(" · 모두 ") + Text("\(status.homes + status.big)채").bold().foregroundColor(Paper.rust)
                    Text("│").foregroundColor(Paper.rule).padding(.horizontal, 4).accessibilityHidden(true)
                    Paper.icon("resident")
                    Text("\(status.people)명").bold().foregroundColor(Paper.rust)
                }
                .frame(height: 25)
                if status.coins > 0 { remark("다 지은 건물 위에 금화 \(status.coins)닢이 있어요. 편집 화면에서 누르면 받아요") }
                if !onDesktop, let open = town.openHistory {
                    Button(action: open) { Text("지은 건물 모두 보기 ›").bold().foregroundColor(Paper.rust).frame(height: 20).contentShape(Rectangle()) }
                        .buttonStyle(.plain).padding(.bottom, 4)
                }
                if !town.tracked || !town.tracksHands {
                    Text(town.tracked ? "타자 · 클릭 · 스크롤은 아직 세지 않아요" : "활동 감지가 꺼져 있어요").font(.system(size: 11)).foregroundColor(Paper.rust).padding(.bottom, 4)
                }
            }
        }
    }
}
