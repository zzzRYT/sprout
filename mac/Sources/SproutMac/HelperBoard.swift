import AppKit
import SproutTown
import SwiftUI

/// What the residents are saving up for and what they ask, on a parchment over the town. The town grows without it: every
/// button here only sends the same `Help` as a click in the picture or an item in the menu bar.
struct HelperBoard: View {
    @ObservedObject var town: TownModel
    /// The wallpaper keeps its own fold.
    let desktop: Bool

    private var opened: Binding<Bool> { desktop ? $town.deskBoardOpen : $town.boardOpen }

    var body: some View {
        let open = opened.wrappedValue, board = town.state.board
        Parchment(width: open ? 330 : 236) {
            Button { opened.wrappedValue.toggle() } label: {
                HStack(spacing: 6) {
                    Text("마을 부탁판").font(.custom("AppleMyungjo", size: 14)).bold()
                    if !open {
                        Paper.icon("cargo")
                        Text(progress(board)).bold().foregroundColor(Paper.rust)
                        if !board.favors.isEmpty { Text("손길 \(board.favors.count)").bold().foregroundColor(Paper.alarm) }
                    }
                    Image(systemName: open ? "chevron.down" : "chevron.up").font(.caption.bold()).foregroundColor(Paper.rust)
                }
                .padding(.leading, 16).frame(maxWidth: .infinity).frame(height: 26).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint(open ? "부탁판 접기" : "부탁판 펼치기")
            if open {
                Paper.rule.frame(height: 2)
                HStack(spacing: 5) {
                    Paper.icon("cargo")
                    Text("자재 ") + Text("\(board.materials)개").bold().foregroundColor(Paper.rust)
                    Text("│").foregroundColor(Paper.rule).padding(.horizontal, 3).accessibilityHidden(true)
                    Image(systemName: "heart.fill").foregroundColor(Paper.alarm).accessibilityHidden(true)
                    Text("고마움 ") + Text("\(board.thanks)").bold().foregroundColor(Paper.rust)
                        + Text(board.next.map { "  \($0.name)까지 \($0.thanks)" } ?? "")
                }
                .frame(height: 24)
                title("이웃의 부탁", board.feasting ? "잔치 중!" : board.habit.map { "\($0.name)가 많은 마을" } ?? "자재가 차면 알아서 지어요")
                ForEach(board.wishes) { wish in
                    HStack(spacing: 6) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(wish.who ?? "").bold().foregroundColor(Paper.rust)
                            Text(wish.text)
                        }
                        Spacer(minLength: 2)
                        if wish.id == board.current {
                            Gauge(have: board.materials, cost: wish.cost)
                        } else {
                            Button(wish.crowded ? "빈자리 없음" : "먼저 · \(wish.cost)") { town.help(.prefer(wish.id)) }
                                .buttonStyle(Stamp()).disabled(wish.crowded)
                                .accessibilityLabel(wish.crowded ? "빈자리가 없어요" : "\(wish.who ?? "")의 부탁 먼저 들어주기, 자재 \(wish.cost)개")
                        }
                        Button { town.help(.pass(wish.id)) } label: { Image(systemName: "arrow.triangle.2.circlepath").contentShape(Rectangle()) }
                            .buttonStyle(.plain).foregroundColor(Paper.rule).help("다른 부탁 듣기").accessibilityLabel("다른 부탁 듣기")
                    }
                    .frame(height: 35)
                    Paper.dashes
                }
                title("작은 손길", "마을에서 말풍선을 눌러도 돼요")
                if board.favors.isEmpty { row { Text("지금은 모두 괜찮아요").foregroundColor(Paper.rule); Spacer() } }
                ForEach(board.favors) { favor in
                    row {
                        Text(favor.text)
                        Spacer(minLength: 2)
                        Button("돕기  +\(Rules.favorReward)") { town.help(.tend(favor.id)) }.buttonStyle(Stamp())
                    }
                }
                Paper.rule.frame(height: 2)
                Text(town.latestReply?.text ?? "하던 일을 하세요. 마을은 그 옆에서 자라요.")
                    .foregroundColor(Paper.leaf).frame(height: 24)
            }
        }
        .environment(\.colorScheme, .light)
    }

    private func progress(_ board: Board) -> String {
        board.wishes.first { $0.id == board.current }.map { "\(board.materials)/\($0.cost)" } ?? "\(board.materials)"
    }

    private func title(_ name: String, _ hint: String) -> some View {
        HStack {
            Text(name).font(.custom("AppleMyungjo", size: 12)).bold()
            Spacer()
            Text(hint).font(.system(size: 10)).foregroundColor(Paper.rust)
        }
        .padding(.top, 5).frame(height: 22)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
    }

    private func row<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        HStack(spacing: 6, content: content).frame(height: 25)
    }

    /// The materials saved so far for the wish in turn.
    private struct Gauge: View {
        let have: Int, cost: Int
        var body: some View {
            ZStack(alignment: .leading) {
                Paper.rule.opacity(0.28)
                Paper.leaf.opacity(0.45).frame(width: 72 * min(1, CGFloat(have) / CGFloat(cost)))
                Text("자재 \(have)/\(cost)").font(.system(size: 11, weight: .bold)).foregroundColor(Paper.ink).frame(width: 72)
            }
            .frame(width: 72, height: 20).cornerRadius(3)
            .accessibilityElement().accessibilityLabel("다음 차례, 자재 \(cost)개 중 \(have)개")
        }
    }

    /// A little wooden stamp of a button.
    private struct Stamp: ButtonStyle {
        @Environment(\.isEnabled) private var enabled
        func makeBody(configuration: Configuration) -> some View {
            configuration.label.font(.system(size: 11, weight: .bold))
                .foregroundColor(enabled ? Color(red: 1, green: 0.95, blue: 0.8) : Paper.rust.opacity(0.75))
                .padding(.horizontal, 8).frame(height: 20)
                .background(enabled ? Paper.rust.opacity(configuration.isPressed ? 0.7 : 1) : Paper.rule.opacity(0.28))
                .cornerRadius(3).contentShape(Rectangle())
        }
    }
}
