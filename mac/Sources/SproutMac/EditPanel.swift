import AppKit
import SproutTown
import SwiftUI

private let night = Color(red: 0.10, green: 0.12, blue: 0.21).opacity(0.96)

/// Turning, zooming and the way into changing the town.
struct TownTools: View {
    @ObservedObject var screen: TownScreen
    /// Starts changing buildings; nil where that is switched on elsewhere.
    let edit: (() -> Void)?
    let zoom: (Int) -> Void

    private func tool(_ title: String, _ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: symbol).frame(width: 28, height: 26).contentShape(Rectangle()) }
            .buttonStyle(.plain).help(title).accessibilityLabel(title)
    }

    var body: some View {
        HStack(spacing: 2) {
            tool("왼쪽으로 돌려 보기", "rotate.left") { screen.turn(by: -1) }
            tool("오른쪽으로 돌려 보기", "rotate.right") { screen.turn(by: 1) }
            Divider().frame(height: 16)
            tool("멀리 보기", "minus.magnifyingglass") { zoom(-1) }
            tool("가까이 보기", "plus.magnifyingglass") { zoom(1) }
            tool("마을 전체 보기", "arrow.up.left.and.down.right.magnifyingglass") { screen.wholeTown() }
            if let edit, !screen.editing {
                Divider().frame(height: 16)
                tool("건물 옮기고 바꾸기", "hammer", action: edit)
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

    private var hint: String {
        if let message = screen.message { return message }
        guard let chosen = screen.selected else { return "바꿀 건물을 고르세요. 다른 곳을 끌면 마을을 둘러볼 수 있어요." }
        if chosen.fixed { return "\(chosen.name)은 마을의 한가운데라 그대로 있어요." }
        return (chosen.sort.isEmpty ? "" : chosen.sort + " · ") + chosen.name + " · " + chosen.story + "\n끌어서 옮기거나 다른 모습을 골라 보세요."
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(hint).font(.system(size: 14, weight: .medium)).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                if let chosen = screen.selected, !chosen.fixed {
                    Button("돌리기") { screen.turnBuilding() }
                    Button("허물기") { screen.remove() }.disabled(chosen.building)
                }
                Button("되돌리기") { screen.undo() }.disabled(town.status.undo == 0)
                Button("완료") { screen.exit?() }.keyboardShortcut(.cancelAction)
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
                        .buttonStyle(.plain).accessibilityLabel("\(offer.name) 모습으로 바꾸기")
                    }
                    Button("다른 모습 더") { screen.moreOffers() }
                }
            }
        }
        .foregroundColor(.white).environment(\.colorScheme, .dark)
        .padding(12).frame(width: 760)
        .background(night, in: RoundedRectangle(cornerRadius: 12))
    }
}

/// The wallpaper's window never becomes key, so every click there is a first click.
final class FirstClickHost<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}
