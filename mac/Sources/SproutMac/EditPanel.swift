import AppKit
import SproutTown
import SwiftUI

private let night = Color(red: 0.10, green: 0.12, blue: 0.21).opacity(0.96), gold = Color(red: 1, green: 0.84, blue: 0.46)

/// Turning, zooming and the way into changing the town.
struct TownTools: View {
    @ObservedObject var screen: TownScreen
    /// Only for its language.
    @ObservedObject var town: TownModel
    /// Starts changing buildings; nil where that is switched on elsewhere.
    let edit: (() -> Void)?
    let zoom: (Int) -> Void

    private func tool(_ title: String, _ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: symbol).frame(width: 28, height: 26).contentShape(Rectangle()) }
            .buttonStyle(.plain).help(title).accessibilityLabel(title)
    }

    var body: some View {
        HStack(spacing: 2) {
            tool(say("왼쪽으로 돌려 보기"), "rotate.left") { screen.turn(by: -1) }
            tool(say("오른쪽으로 돌려 보기"), "rotate.right") { screen.turn(by: 1) }
            Divider().frame(height: 16)
            tool(say("멀리 보기"), "minus.magnifyingglass") { zoom(-1) }
            tool(say("가까이 보기"), "plus.magnifyingglass") { zoom(1) }
            tool(say("마을 전체 보기"), "arrow.up.left.and.down.right.magnifyingglass") { screen.wholeTown() }
            if let edit, !screen.editing {
                Divider().frame(height: 16)
                tool(say("건물 옮기고 바꾸기, 상점"), "hammer", action: edit)
            }
        }
        .font(.system(size: 14, weight: .medium)).foregroundColor(.white)
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(night, in: RoundedRectangle(cornerRadius: 10))
        .fixedSize()
    }
}

/// What can be done with the chosen building.
struct EditPanel: View {
    @ObservedObject var screen: TownScreen
    @ObservedObject var town: TownModel
    /// Whether there is room for all that the shop has at once.
    let tall: Bool

    private var hint: String {
        if let placing = screen.placing { return say("{0}: 원하는 자리를 누르면 지어요. 다른 건물이 있던 자리도 돼요.", placing.name) + "\n" + (screen.plan.map(\.note).flatMap { $0.isEmpty ? nil : $0 } ?? " ") } // two lines in any case, so that nothing jumps
        if let note = screen.plan?.note, !note.isEmpty { return note }
        if let message = screen.message { return message }
        if screen.shopping {
            if screen.shelf != TownScreen.store { return say("옛이야기와 세계 문화유산에서 본뜬 곳들이에요. 한 마을에 한 채씩, 사면 보관함으로 가요.") }
            return screen.wares().isEmpty ? say("아직 비어 있어요. 상점에서 산 건물이 여기로 와요.") : say("사 둔 건물이에요. 「놓기」를 누르고 원하는 자리를 고르세요.")
        }
        guard let chosen = screen.selected else { return say("바꿀 건물을 고르세요. 다른 곳을 끌면 마을을 둘러볼 수 있어요.") }
        if chosen.fixed { return say("{0}은 마을의 한가운데라 그대로 있어요.", chosen.name) }
        return (chosen.sort.isEmpty ? "" : chosen.sort + " · ") + chosen.name + " · " + chosen.story + "\n" + (screen.offers.isEmpty ? say("끌어서 옮기거나 돌려 보세요.") : say("끌어서 옮기거나 다른 모습을 골라 보세요."))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(hint).font(.system(size: 14, weight: .medium)).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                Text(say("금화 {0}닢", town.status.purse)).font(.system(size: 14, weight: .bold)).monospacedDigit().foregroundColor(gold)
                if town.status.coins > 0 { Button(say("모두 받기 {0}닢", town.status.coins)) { screen.collect() } }
                Button(screen.shopping ? say("상점 닫기") : say("상점")) { screen.shop(!screen.shopping) }
                Spacer(minLength: 8)
                if let chosen = screen.selected, !chosen.fixed {
                    Button(say("돌리기")) { screen.turnBuilding() }
                    Button(chosen.bought ? say("보관하기") : say("허물기")) { screen.remove() }.disabled(chosen.building)
                }
                if screen.placing != nil { Button(say("돌리기")) { screen.turnBuilding() } }
                Button(say("되돌리기")) { screen.undo() }.disabled(town.status.undo == 0)
                if screen.placing != nil { Button(say("그만두기")) { screen.shop(true) }.keyboardShortcut(.cancelAction) } else { Button(say("완료")) { screen.exit?() }.keyboardShortcut(.cancelAction) }
            }
            if !screen.offers.isEmpty {
                HStack(alignment: .bottom, spacing: 8) {
                    ForEach(screen.offers) { offer in
                        Button { screen.reshape(offer) } label: {
                            VStack(spacing: 3) {
                                if let image = TownView.cgImage(offer.picture) {
                                    Image(decorative: image, scale: 1).resizable().interpolation(.none).aspectRatio(contentMode: .fit).frame(width: 128, height: 104)
                                }
                                Text(offer.name).font(.system(size: 11))
                            }
                            .padding(5).background(Color.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 7)).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel(say("{0} 모습으로 바꾸기", offer.name))
                    }
                    Button(say("다른 모습 더")) { screen.moreOffers() }
                }
            }
            if screen.shopping {
                let all = town.village.shop()
                HStack(spacing: 6) {
                    ForEach(all.map(\.shelf).reduce(into: [TownScreen.store]) { if $0.last != $1 { $0.append($1) } }, id: \.self) { shelf in
                        let on = shelf == screen.shelf
                        Button { screen.shop(true, shelf: shelf) } label: {
                            Text(shelf == TownScreen.store ? "\(say(shelf)) \(all.filter(\.stored).count)" : say(shelf)).lineLimit(1).minimumScaleFactor(0.8).foregroundColor(on ? night : .white).padding(.horizontal, 8).padding(.vertical, 3)
                                .background(on ? gold : Color.white.opacity(0.2), in: RoundedRectangle(cornerRadius: 5))
                        }
                        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                ScrollView {
                    let wares = screen.wares()
                    Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                        ForEach(Array(stride(from: 0, to: wares.count, by: 4)), id: \.self) { row in
                            GridRow { ForEach(wares[row..<min(row + 4, wares.count)]) { WareCard(screen: screen, ware: $0) } }
                        }
                    }
                }
                .id(screen.shelf) // a new shelf is read from its top
                .frame(height: tall && screen.wares().count > 4 ? 502 : 236)
            }
        }
        .foregroundColor(.white).environment(\.colorScheme, .dark)
        .padding(12).frame(minWidth: 560, idealWidth: 760, maxWidth: 760)
        .background(night, in: RoundedRectangle(cornerRadius: 12))
    }
}

/// Something the shop has: its picture, the story it comes from and what it costs.
private struct WareCard: View {
    let screen: TownScreen
    let ware: Village.Ware

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Group { if let picture = screen.pictures[ware.form] { Image(decorative: picture, scale: 1).resizable().interpolation(.none).aspectRatio(contentMode: .fit) } }
                .frame(maxWidth: .infinity).frame(height: 122)
            Text(ware.name).font(.system(size: 13, weight: .bold))
            Text(say("{0}.", ware.tale)).font(.system(size: 11)).foregroundColor(.white.opacity(0.8)).frame(maxWidth: .infinity, minHeight: 56, maxHeight: .infinity, alignment: .topLeading)
            HStack {
                Text(ware.owned ? "" : say("{0}닢", ware.price)).font(.system(size: 13, weight: .bold)).foregroundColor(gold)
                Spacer()
                if ware.here || !ware.owned && ware.short > 0 {
                    Text(ware.here ? say("마을에 있어요") : say("{0}닢 더 모으면", ware.short)).font(.system(size: 11, weight: .medium))
                } else {
                    Button(ware.owned ? say("놓기") : say("사기")) { ware.owned ? screen.place(ware) : screen.buy(ware) }
                        .accessibilityLabel(ware.owned ? say("{0} 놓기", ware.name) : say("{0} 사기", ware.name))
                }
            }
            .frame(height: 22)
        }
        .padding(7).frame(maxHeight: .infinity).background(Color.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 7))
    }
}

/// The wallpaper's window never becomes key, so every click there is a first click.
final class FirstClickHost<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}
