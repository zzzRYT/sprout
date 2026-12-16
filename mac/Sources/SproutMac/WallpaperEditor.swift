import AppKit
import SproutTown

/// Inline confirmation keeps the selected silhouette visible. No app activation
/// or permission to monitor global mouse/keyboard events is needed.
@MainActor
final class WallpaperEditor: NSStackView {
    private let label = NSTextField(labelWithString: "")
    private let cancel = NSButton(title: "취소", target: nil, action: nil)
    private let confirm = NSButton(title: "철거", target: nil, action: nil)
    private let finish = NSButton(title: "편집 종료", target: nil, action: nil)
    private let exit: () -> Void
    private let commit: (Building) throws -> Bool
    private var selected: Building?
    private(set) var highlight: Int?

    init(exit: @escaping () -> Void, commit: @escaping (Building) throws -> Bool) {
        self.exit = exit
        self.commit = commit
        super.init(frame: .zero)
        orientation = .horizontal
        alignment = .centerY
        spacing = 10
        edgeInsets = NSEdgeInsets(top: 10, left: 16, bottom: 10, right: 12)
        wantsLayer = true
        layer?.backgroundColor = NSColor(srgbRed: 0.10, green: 0.12, blue: 0.21, alpha: 0.96).cgColor
        layer?.cornerRadius = 12
        appearance = NSAppearance(named: .darkAqua)
        label.font = .systemFont(ofSize: 14, weight: .medium)
        label.textColor = .white
        confirm.bezelColor = .systemRed
        for button in [cancel, confirm, finish] {
            button.target = self
            button.bezelStyle = .rounded
        }
        cancel.action = #selector(clear)
        confirm.action = #selector(approve)
        finish.action = #selector(endEditingMode)
        [label, cancel, confirm, finish].forEach { addArrangedSubview($0) }
        clear()
    }

    required init?(coder: NSCoder) { fatalError() }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    func hover(_ building: Building?) {
        guard selected == nil, highlight != building?.serial else { return }
        highlight = building?.serial
        if let building {
            label.stringValue = "마을 편집   ·   \(building.design.kind.displayName)  #\(building.serial)   ·   클릭하여 철거 선택"
        } else {
            clear()
        }
    }

    func select(_ building: Building) {
        guard selected == nil, building.canDemolish else { return }
        selected = building
        highlight = building.serial
        label.stringValue = "\(building.design.kind.displayName) #\(building.serial)  ·  철거할까요? 잔해가 남고 되돌릴 수 없어요."
        cancel.isHidden = false
        confirm.isHidden = false
    }

    @objc private func approve() {
        guard let selection = selected else { return }
        clear()
        do {
            label.stringValue = try commit(selection)
                ? "마을 편집   ·   철거를 시작했어요."
                : "이 건물은 더 이상 철거할 수 없어요."
        } catch {
            label.stringValue = "저장할 수 없어 철거하지 않았어요."
        }
    }

    @objc private func clear() {
        selected = nil
        highlight = nil
        label.stringValue = "마을 편집   ·   철거할 건물을 선택하세요."
        cancel.isHidden = true
        confirm.isHidden = true
    }

    @objc private func endEditingMode() { exit() }
}
