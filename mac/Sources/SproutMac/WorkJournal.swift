import AppKit
import SproutTown
import SwiftUI

/// The day's work on a small parchment over the town: what was done, what the town sees more of for it, and why it builds
/// what it builds.
struct WorkJournal: View {
    @ObservedObject var town: TownModel

    static func time(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        return minutes < 60 ? "\(minutes)분" : "\(minutes / 60)시간 \(minutes % 60)분"
    }

    private func entry(_ habit: Habit) -> some View {
        let amount = town.status.today.amount(of: habit)
        return HStack(spacing: 4) {
            Text(habit.title)
            Spacer(minLength: 2)
            Text(habit.isTime ? Self.time(amount) : "\(Int(amount))번").bold().foregroundColor(Paper.rust)
            Text("➜").foregroundColor(Paper.rule).accessibilityHidden(true)
            Text(town.village.leads(habit)).frame(width: 104, alignment: .leading)
        }
        .frame(height: 20)
        .accessibilityElement(children: .combine)
    }

    private func remark(_ text: String) -> some View {
        Text(text).font(.system(size: 11)).lineLimit(2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.bottom, 3)
    }

    var body: some View {
        let open = town.journalOpen, status = town.status
        Parchment(width: open ? 280 : 220) {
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
                ForEach(Habit.allCases, id: \.self) { habit in
                    entry(habit)
                    Paper.dashes(filled: status.turn(of: habit))
                }
                if !status.next.isEmpty {
                    remark("가장 많이 찬 줄이 다음 집을 정해요").padding(.top, 5)
                    (Text("다음 집 ") + Text(status.next).bold().foregroundColor(Paper.rust)).frame(height: 18)
                }
                Paper.rule.frame(height: 2).padding(.top, 3)
                HStack(spacing: 5) {
                    Paper.icon("cargo")
                    if let site = status.site {
                        Text("\(site.name) 짓는 중 ") + Text("\(Int(site.part * 100))%").bold().foregroundColor(Paper.rust)
                    } else {
                        Text("다음 건물을 기다리고 있어요")
                    }
                }
                .frame(height: 22)
                if let site = status.site { remark(site.why + (site.why.isEmpty ? "" : "\n") + "지금처럼 일하면 \(site.left)쯤 뒤에 완성돼요") }
                if let last = status.last { remark("앞서 지은 \(last.name) – \(last.why)") }
                Paper.dashes()
                HStack(spacing: 5) {
                    Paper.icon("house")
                    Text("오늘 ") + Text("\(status.today.built)채").bold().foregroundColor(Paper.rust) + Text(" · 모두 ") + Text("\(status.homes + status.big)채").bold().foregroundColor(Paper.rust)
                    Text("│").foregroundColor(Paper.rule).padding(.horizontal, 4).accessibilityHidden(true)
                    Paper.icon("resident")
                    Text("\(status.people)명").bold().foregroundColor(Paper.rust)
                }
                .frame(height: 25)
                if !town.tracked || !town.tracksHands {
                    Text(town.tracked ? "타자 · 클릭 · 스크롤은 아직 세지 않아요" : "활동 감지가 꺼져 있어요").font(.system(size: 11)).foregroundColor(Paper.rust).padding(.bottom, 4)
                }
            }
        }
    }
}
