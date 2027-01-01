import AppKit
import SproutTown
import SwiftUI

/// The day's work on a small parchment over the town: what was done, what the town sees more of for it, and why it builds
/// what it builds.
struct WorkJournal: View {
    @ObservedObject var town: TownModel
    /// Behind the desktop icons most clicks go elsewhere, so nothing there asks for one.
    var onDesktop = false

    /// How wide a line's parts are: what was done, how far it is, how much today, what it builds.
    private var columns: (CGFloat, CGFloat, CGFloat, CGFloat) {
        switch Language.current {
        case .ko: return (48, 68, 58, 104)
        case .en: return (60, 76, 64, 156)
        case .ja: return (62, 72, 64, 132)
        case .zh: return (50, 76, 64, 112)
        }
    }

    private var heading: Font {
        switch Language.current {
        case .ko: return .custom("AppleMyungjo", size: 14)
        case .en: return .system(size: 14, design: .serif)
        case .ja: return .custom("Hiragino Mincho ProN", size: 14)
        case .zh: return .custom("Songti SC", size: 14)
        }
    }

    static func time(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes < 60 ? say("{0}분", minutes) : say("{0}시간 {1}분", minutes / 60, minutes % 60)
    }

    private func entry(_ habit: Habit) -> some View {
        let amount = town.status.today.amount(of: habit), today = habit.isTime ? Self.time(amount) : say("{0}번", Int(amount))
        let progress = town.status.progress(of: habit), unit: Double = habit.isTime ? 60 : 1
        // It is full only once it decides.
        let now = Int(progress.now / unit + 0.001), full = Int((progress.need / unit - 0.001).rounded(.up))
        let need = progress.need <= 0 ? "–" : habit.isTime ? say("{0}분", full) : say("{0}번", full)
        return line(Text(habit.title), Text("\(now)").bold().foregroundColor(Paper.rust) + Text(" / \(need)"), Text(today).bold().foregroundColor(Paper.rust), Text(town.village.leads(habit)))
            .frame(height: 20)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(say("{0}, 현재 {1}, 필요 {2}, 오늘 누적 {3}, {4}", habit.title, now, need, today, town.village.leads(habit)))
    }

    private func line(_ title: Text, _ progress: Text, _ today: Text, _ leads: Text) -> some View {
        HStack(spacing: 5) {
            title.frame(width: columns.0, alignment: .leading)
            progress.frame(width: columns.1, alignment: .trailing)
            Text("│").foregroundColor(Paper.rule)
            today.frame(width: columns.2, alignment: .trailing)
            Text("➜").foregroundColor(Paper.rule)
            leads.frame(width: columns.3, alignment: .leading)
        }
    }

    private func remark(_ text: String) -> some View {
        Text(text).font(.system(size: 11)).lineLimit(2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.bottom, 3)
    }

    var body: some View {
        let open = town.journalOpen, status = town.status
        Parchment(width: open ? 60 + (columns.0 + columns.1 + columns.2 + columns.3) / 0.87 : 220) {
            Button { town.journalOpen.toggle() } label: {
                HStack(spacing: 6) {
                    Text(say("오늘의 작업 일지")).font(heading).bold()
                    Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption.bold()).foregroundColor(Paper.rust)
                }
                .padding(.leading, 16).frame(maxWidth: .infinity).frame(height: 26).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint(open ? say("일지 접기") : say("일지 펼치기"))
            if open {
                Paper.rule.frame(height: 2)
                line(Text(say("한 일")), Text(say("현재 / 필요")), Text(say("오늘 누적")), Text(say("짓는 것"))).font(.system(size: 10)).frame(height: 16).accessibilityHidden(true)
                Paper.dashes
                ForEach(Habit.allCases, id: \.self) { habit in
                    entry(habit)
                    Paper.dashes
                }
                if !status.next.isEmpty {
                    remark(say("필요한 만큼 먼저 채운 일이 다음 건물을 정하고 다시 0부터 쌓여요")).padding(.top, 5)
                    (Text(say("다음 집") + " ") + Text(status.next).bold().foregroundColor(Paper.rust)).frame(height: 18)
                }
                Paper.rule.frame(height: 2).padding(.top, 3)
                HStack(spacing: 5) {
                    Paper.icon("house")
                    Text(say("오늘") + " ") + Text(say("{0}채", status.today.built)).bold().foregroundColor(Paper.rust) + Text(" · " + say("모두") + " ") + Text(say("{0}채", status.homes + status.big)).bold().foregroundColor(Paper.rust)
                    Text("│").foregroundColor(Paper.rule).padding(.horizontal, 4).accessibilityHidden(true)
                    Paper.icon("resident")
                    Text(say("{0}명", status.people)).bold().foregroundColor(Paper.rust)
                }
                .frame(height: 25)
                if status.coins > 0 { remark(say("다 지은 건물 위에 금화 {0}닢이 있어요. 편집 화면에서 누르면 받아요", status.coins)) }
                if !onDesktop, let open = town.openHistory {
                    Button(action: open) { Text(say("지은 건물 모두 보기 ›")).bold().foregroundColor(Paper.rust).frame(height: 20).contentShape(Rectangle()) }
                        .buttonStyle(.plain).padding(.bottom, 4)
                }
                if !town.tracked || !town.tracksHands {
                    Text(town.tracked ? say("타자 · 클릭 · 스크롤은 아직 세지 않아요") : say("활동 감지가 꺼져 있어요")).font(.system(size: 11)).foregroundColor(Paper.rust).padding(.bottom, 4)
                }
            }
        }
    }
}
