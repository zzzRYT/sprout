import AppKit
import SproutTown
import SwiftUI

struct SpeedControls: View {
    @ObservedObject var town: TownModel

    var body: some View {
        HStack(spacing: 6) {
            Picker("마을 배속", selection: Binding(get: { town.state.speed }, set: { town.setSpeed($0) })) {
                ForEach(TownSpeed.allCases, id: \.self) { rate in
                    Text("\(rate.rawValue)×").tag(rate)
                }
            }
            .labelsHidden()
            .pickerStyle(.segmented)
            .frame(width: 124)
            HoldControl(town: town).frame(width: 94, height: 26)
        }
        .fixedSize()
    }
}

private struct HoldControl: NSViewRepresentable {
    let town: TownModel

    func makeNSView(context: Context) -> BoostButton {
        let button = BoostButton(title: "▶▶ 꾹 4×", target: nil, action: nil)
        button.bezelStyle = .rounded
        button.setButtonType(.momentaryPushIn)
        button.toolTip = "누르고 있는 동안 4배속으로 진행해요."
        button.setAccessibilityLabel("누르는 동안 마을 4배속")
        return button
    }

    func updateNSView(_ button: BoostButton, context: Context) { button.town = town }
}

private final class BoostButton: NSButton {
    weak var town: TownModel?

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        guard isEnabled, let town else { return }
        // AppKit tracks the release even when the pointer leaves the button.
        town.hold(true)
        defer { town.hold(false) }
        super.mouseDown(with: event)
    }
}
