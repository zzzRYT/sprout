import AppKit
import SproutTown
import SwiftUI

/// What the residents ask and what the user means to do, on a parchment over the town. Every button here sends the
/// same `Help` as a click in the picture or an item in the menu bar.
struct HelperBoard: View {
    @ObservedObject var town: TownModel
    /// The wallpaper never takes the keyboard, so writing there leads to the game window.
    var write: (() -> Void)?
    @State private var words = ""

    private var opened: Binding<Bool> { write == nil ? $town.boardOpen : $town.deskBoardOpen }

    var body: some View {
        let open = opened.wrappedValue, board = town.state.board
        Parchment(width: open ? 330 : 236) {
            Button { opened.wrappedValue.toggle() } label: {
                HStack(spacing: 6) {
                    Text("마을 부탁판").font(.custom("AppleMyungjo", size: 14)).bold()
                    if !open {
                        Paper.icon("cargo")
                        Text("\(board.materials)").bold().foregroundColor(Paper.rust)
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
                title("이웃의 부탁", board.feasting ? "잔치 중!" : "들어주면 바로 지어요")
                ForEach(board.wishes) { wish in
                    HStack(spacing: 6) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(wish.who ?? "").bold().foregroundColor(Paper.rust)
                            Text(wish.text)
                        }
                        Spacer(minLength: 2)
                        Button(wish.missing ?? "자재 \(wish.cost)개") { town.help(.grant(wish.id)) }
                            .buttonStyle(Stamp()).disabled(wish.missing != nil)
                            .accessibilityLabel("\(wish.who ?? "")의 부탁 들어주기, 자재 \(wish.cost)개")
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
                title("내 할 일", "끝낼 때마다 자재 +\(Rules.choreReward)")
                if !board.chores.isEmpty {
                    ScrollView {
                        VStack(spacing: 0) { ForEach(board.chores) { chore($0) } }
                    }
                    .frame(height: CGFloat(min(board.chores.count, 5)) * 22)
                }
                if let write {
                    Button("할 일 적기", action: write).buttonStyle(Stamp()).frame(height: 28)
                } else {
                    HStack(spacing: 6) {
                        TextField("할 일을 적고 Return", text: $words).textFieldStyle(.plain).onSubmit(add)
                            .padding(.horizontal, 6).frame(height: 21).background(Color.white.opacity(0.45)).cornerRadius(3)
                        Button("적기", action: add).buttonStyle(Stamp()).disabled(words.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    .frame(height: 29)
                }
                Paper.rule.frame(height: 2)
                Text(town.latestReply?.text ?? "마을은 기다려 줘요. 할 수 있을 때 도와주세요.")
                    .foregroundColor(Paper.leaf).frame(height: 24)
            }
        }
        .environment(\.colorScheme, .light)
    }

    private func add() {
        if town.help(.add(words)) != nil { words = "" }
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

    private func chore(_ chore: Helper.Chore) -> some View {
        let done = chore.done != nil
        return HStack(spacing: 6) {
            Button { town.help(done ? .reopen(chore.id) : .finish(chore.id)) } label: {
                HStack(spacing: 6) {
                    Image(systemName: done ? "checkmark.square.fill" : "square").foregroundColor(done ? Paper.leaf : Paper.rust)
                    Text(chore.title).strikethrough(done).opacity(done ? 0.6 : 1).truncationMode(.tail)
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(chore.title).accessibilityValue(done ? "끝냄" : "할 일")
            Button { town.help(.remove(chore.id)) } label: { Image(systemName: "xmark").font(.system(size: 9, weight: .bold)).contentShape(Rectangle()) }
                .buttonStyle(.plain).foregroundColor(Paper.rule).accessibilityLabel("\(chore.title) 지우기")
        }
        .frame(height: 22)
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
