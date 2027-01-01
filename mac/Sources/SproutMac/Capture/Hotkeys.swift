import AppKit
import Carbon.HIToolbox
import SproutTown
import SwiftUI

enum CaptureAction: String, CaseIterable, Identifiable {
    case area, window, fullscreen, text

    var id: String { rawValue }

    var title: String {
        switch self {
        case .area: return say("영역 캡처")
        case .window: return say("창 캡처")
        case .fullscreen: return say("전체 화면 캡처")
        case .text: return say("텍스트 인식")
        }
    }

    /// ⌃⌥⌘ combinations, clear of the macOS screenshot keys and of other capture tools' usual ones.
    var defaultShortcut: Shortcut {
        let key = [CaptureAction.area: kVK_ANSI_4, .window: kVK_ANSI_5, .fullscreen: kVK_ANSI_3, .text: kVK_ANSI_T][self]!
        return Shortcut(carbonKeyCode: key, carbonModifiers: controlKey | optionKey | cmdKey)
    }
}

/// A global key combination as Carbon registers it: virtual key code plus modifier mask.
struct Shortcut: Codable, Equatable {
    var carbonKeyCode: Int
    var carbonModifiers: Int

    init(carbonKeyCode: Int, carbonModifiers: Int) {
        self.carbonKeyCode = carbonKeyCode
        self.carbonModifiers = carbonModifiers
    }

    /// nil unless ⌘, ⌃ or ⌥ is held (or the key is a function key): a plain or shifted key would swallow typing.
    init?(event: NSEvent) {
        let flags = event.modifierFlags
        var mask = 0
        if flags.contains(.command) { mask |= cmdKey }
        if flags.contains(.shift) { mask |= shiftKey }
        if flags.contains(.option) { mask |= optionKey }
        if flags.contains(.control) { mask |= controlKey }
        let code = Int(event.keyCode)
        guard mask & (cmdKey | optionKey | controlKey) != 0 || Self.functionKeys.contains(code) else { return nil }
        self.init(carbonKeyCode: code, carbonModifiers: mask)
    }

    var display: String {
        var text = ""
        if carbonModifiers & controlKey != 0 { text += "⌃" }
        if carbonModifiers & optionKey != 0 { text += "⌥" }
        if carbonModifiers & shiftKey != 0 { text += "⇧" }
        if carbonModifiers & cmdKey != 0 { text += "⌘" }
        return text + (Self.names[carbonKeyCode] ?? say("키 {0}", Int(carbonKeyCode)))
    }

    private static let functionKeys: Set<Int> = [kVK_F1, kVK_F2, kVK_F3, kVK_F4, kVK_F5, kVK_F6, kVK_F7, kVK_F8, kVK_F9, kVK_F10, kVK_F11, kVK_F12]

    // shortcut: names follow the ANSI layout, upgrade to UCKeyTranslate if other layouts need their own labels.
    private static let names: [Int: String] = [
        kVK_ANSI_A: "A", kVK_ANSI_B: "B", kVK_ANSI_C: "C", kVK_ANSI_D: "D", kVK_ANSI_E: "E", kVK_ANSI_F: "F", kVK_ANSI_G: "G",
        kVK_ANSI_H: "H", kVK_ANSI_I: "I", kVK_ANSI_J: "J", kVK_ANSI_K: "K", kVK_ANSI_L: "L", kVK_ANSI_M: "M", kVK_ANSI_N: "N",
        kVK_ANSI_O: "O", kVK_ANSI_P: "P", kVK_ANSI_Q: "Q", kVK_ANSI_R: "R", kVK_ANSI_S: "S", kVK_ANSI_T: "T", kVK_ANSI_U: "U",
        kVK_ANSI_V: "V", kVK_ANSI_W: "W", kVK_ANSI_X: "X", kVK_ANSI_Y: "Y", kVK_ANSI_Z: "Z",
        kVK_ANSI_0: "0", kVK_ANSI_1: "1", kVK_ANSI_2: "2", kVK_ANSI_3: "3", kVK_ANSI_4: "4", kVK_ANSI_5: "5", kVK_ANSI_6: "6",
        kVK_ANSI_7: "7", kVK_ANSI_8: "8", kVK_ANSI_9: "9",
        kVK_ANSI_Minus: "-", kVK_ANSI_Equal: "=", kVK_ANSI_LeftBracket: "[", kVK_ANSI_RightBracket: "]", kVK_ANSI_Backslash: "\\",
        kVK_ANSI_Semicolon: ";", kVK_ANSI_Quote: "'", kVK_ANSI_Comma: ",", kVK_ANSI_Period: ".", kVK_ANSI_Slash: "/", kVK_ANSI_Grave: "`",
        kVK_Space: "Space", kVK_Return: "↩", kVK_Tab: "⇥", kVK_Delete: "⌫", kVK_ForwardDelete: "⌦", kVK_Escape: "⎋",
        kVK_LeftArrow: "←", kVK_RightArrow: "→", kVK_UpArrow: "↑", kVK_DownArrow: "↓",
        kVK_F1: "F1", kVK_F2: "F2", kVK_F3: "F3", kVK_F4: "F4", kVK_F5: "F5", kVK_F6: "F6", kVK_F7: "F7", kVK_F8: "F8",
        kVK_F9: "F9", kVK_F10: "F10", kVK_F11: "F11", kVK_F12: "F12",
    ]
}

/// One saved combination per action. A cleared action stays cleared; an action never touched keeps its default.
final class HotkeyStore {
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    private func key(_ action: CaptureAction) -> String { "hotkey.\(action.rawValue)" }

    func shortcut(for action: CaptureAction) -> Shortcut? {
        guard let saved = defaults.string(forKey: key(action)) else { return action.defaultShortcut }
        return try? JSONDecoder().decode(Shortcut.self, from: Data(saved.utf8))
    }

    /// nil clears. false when another action already has the combination; nothing changes then.
    @discardableResult
    func set(_ shortcut: Shortcut?, for action: CaptureAction) -> Bool {
        if let shortcut, CaptureAction.allCases.contains(where: { $0 != action && self.shortcut(for: $0) == shortcut }) { return false }
        // An empty string, unlike a missing key, records that the user cleared it.
        let json = shortcut.flatMap { try? JSONEncoder().encode($0) }.map { String(decoding: $0, as: UTF8.self) }
        defaults.set(json ?? "", forKey: key(action))
        return true
    }
}

/// Registers the saved combinations with Carbon, which needs no Accessibility or Input Monitoring permission.
@MainActor
final class HotkeyCenter {
    private var refs: [EventHotKeyRef] = []
    private var handler: EventHandlerRef?
    private var onAction: (CaptureAction) -> Void = { _ in }
    /// Actions macOS refused to register.
    private(set) var failed: Set<CaptureAction> = []

    func register(_ store: HotkeyStore, onAction: @escaping (CaptureAction) -> Void) {
        pause()
        self.onAction = onAction
        if handler == nil {
            var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetEventDispatcherTarget(), { _, event, info in
                var id = EventHotKeyID()
                GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil,
                                  MemoryLayout<EventHotKeyID>.size, nil, &id)
                let index = Int(id.id)
                MainActor.assumeIsolated {
                    guard let info, CaptureAction.allCases.indices.contains(index) else { return }
                    Unmanaged<HotkeyCenter>.fromOpaque(info).takeUnretainedValue().onAction(CaptureAction.allCases[index])
                }
                return noErr
            }, 1, &spec, Unmanaged.passUnretained(self).toOpaque(), &handler)
        }
        failed = []
        for (index, action) in CaptureAction.allCases.enumerated() {
            guard let shortcut = store.shortcut(for: action) else { continue }
            var ref: EventHotKeyRef?
            let status = RegisterEventHotKey(UInt32(shortcut.carbonKeyCode), UInt32(shortcut.carbonModifiers),
                                             EventHotKeyID(signature: 0x5350_5254, id: UInt32(index)), // 'SPRT'
                                             GetEventDispatcherTarget(), 0, &ref)
            if status == noErr, let ref { refs.append(ref) } else { failed.insert(action) }
        }
    }

    /// While a combination is being recorded the old ones must not fire.
    func pause() {
        refs.forEach { UnregisterEventHotKey($0) }
        refs = []
    }
}

/// Click, press a combination, done. ✕ or Delete clears, Esc leaves it as it was.
final class RecorderField: NSView {
    var shortcut: Shortcut? { didSet { refresh() } }
    /// false rejects the combination (another action has it).
    var onChange: (Shortcut?) -> Bool = { _ in true }
    var onRecording: (Bool) -> Void = { _ in }
    private let label = NSTextField(labelWithString: "")
    private let clear = NSButton(title: "✕", target: nil, action: nil)
    private var note: String?
    private(set) var recording = false {
        didSet {
            guard recording != oldValue else { return }
            onRecording(recording)
            refresh()
        }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.cornerRadius = 6
        layer?.borderWidth = 1
        label.alignment = .center
        label.font = .monospacedSystemFont(ofSize: 13, weight: .medium)
        clear.isBordered = false
        clear.target = self
        clear.action = #selector(clearShortcut)
        clear.setAccessibilityLabel(say("단축키 지우기"))
        for view in [label, clear] {
            view.translatesAutoresizingMaskIntoConstraints = false
            addSubview(view)
        }
        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: 170), heightAnchor.constraint(equalToConstant: 26),
            label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 8), label.centerYAnchor.constraint(equalTo: centerYAnchor),
            label.trailingAnchor.constraint(equalTo: clear.leadingAnchor, constant: -2),
            clear.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -4), clear.centerYAnchor.constraint(equalTo: centerYAnchor),
            clear.widthAnchor.constraint(equalToConstant: 20),
        ])
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        refresh()
    }

    required init?(coder: NSCoder) { fatalError() }

    private func refresh() {
        label.stringValue = recording ? (note ?? say("단축키를 누르세요")) : shortcut?.display ?? say("단축키 기록")
        label.textColor = recording ? .controlAccentColor : shortcut == nil ? .secondaryLabelColor : .labelColor
        clear.isHidden = shortcut == nil || recording
        // Layer colours don't follow the appearance by themselves.
        effectiveAppearance.performAsCurrentDrawingAppearance {
            layer?.borderColor = (recording ? NSColor.controlAccentColor : .separatorColor).cgColor
            layer?.backgroundColor = NSColor.controlBackgroundColor.cgColor
        }
        setAccessibilityLabel(shortcut?.display ?? say("단축키 없음"))
    }

    override func viewDidChangeEffectiveAppearance() { refresh() }
    override func viewDidMoveToWindow() { refresh() }
    override var acceptsFirstResponder: Bool { true }

    override func mouseDown(with event: NSEvent) {
        note = nil
        recording = window?.makeFirstResponder(self) == true
    }

    override func resignFirstResponder() -> Bool {
        recording = false
        return true
    }

    @objc private func clearShortcut() {
        if onChange(nil) { shortcut = nil }
    }

    // ⌘ combinations arrive here before keyDown, and would otherwise reach the menus.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        guard recording, event.type == .keyDown else { return super.performKeyEquivalent(with: event) }
        keyDown(with: event)
        return true
    }

    override func keyDown(with event: NSEvent) {
        guard recording else { return super.keyDown(with: event) }
        let plain = event.modifierFlags.intersection([.command, .option, .control, .shift]).isEmpty
        if plain && Int(event.keyCode) == kVK_Escape {
            window?.makeFirstResponder(nil)
        } else if plain && [kVK_Delete, kVK_ForwardDelete].contains(Int(event.keyCode)) {
            clearShortcut()
            window?.makeFirstResponder(nil)
        } else if let next = Shortcut(event: event) {
            if onChange(next) {
                shortcut = next
                window?.makeFirstResponder(nil)
            } else {
                note = say("다른 동작이 쓰는 조합이에요")
                refresh()
                NSSound.beep()
            }
        } else {
            note = say("⌘ ⌃ ⌥ 중 하나와 함께 누르세요")
            refresh()
            NSSound.beep()
        }
    }
}

struct ShortcutRecorder: NSViewRepresentable {
    let shortcut: Shortcut?
    let onChange: (Shortcut?) -> Bool
    let onRecording: (Bool) -> Void

    func makeNSView(context: Context) -> RecorderField { RecorderField() }

    func updateNSView(_ field: RecorderField, context: Context) {
        field.onChange = onChange
        field.onRecording = onRecording
        if !field.recording && field.shortcut != shortcut { field.shortcut = shortcut }
    }
}
