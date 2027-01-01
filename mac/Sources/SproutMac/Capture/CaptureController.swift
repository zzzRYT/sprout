import AppKit
import SproutTown
import SwiftUI

/// A capture that may still become a building: what the town may know about it, and the picture as it was
/// taken, kept only until its text has been read.
struct Material {
    let shot: CaptureFeatures
    let image: CGImage
    let scale: CGFloat

    enum Method {
        case rules, featurePrint

        static var current: Method {
            if #available(macOS 14, *) { return .featurePrint }
            return .rules
        }
    }

    // Preserve capture order even on the cold start of Vision. OCR is
    // independent so a long page never delays the next category decision.
    private static let categories = DispatchQueue(label: "Sprout.categories", qos: .userInitiated)

    func classify(using method: Method = .current, done: @escaping (CaptureFeatures) -> Void) {
        guard #available(macOS 14, *), method == .featurePrint else {
            done(shot)
            return
        }
        Self.categories.async {
            let result = shot.classified(as: try? CaptureClassifier.category(of: image))
            DispatchQueue.main.async { done(result) }
        }
    }
}

/// Runs a capture from hotkey to editor, and hands the town what it may know about it.
@MainActor
final class CaptureController: ObservableObject {
    let hotkeys: HotkeyStore
    let history: CaptureHistory
    private let defaults: UserDefaults
    private let center = HotkeyCenter()
    private let overlay = CaptureOverlay()
    private var editors: [NSWindow] = []
    private var pins: [PinWindow] = []
    private var busy = false
    private var recordingShortcut = false
    /// A capture was taken, whether or not it is added to the town.
    var didCapture: () -> Void = {}
    /// Derived features only: the town never receives the picture. Returns the number its house can be corrected by, or 0.
    var onCapture: (CaptureFeatures) -> Int = { _ in 0 }
    /// Where on a display the picture lands for that number, in screen points; nil when the town is not showing there.
    var landing: (Int, NSScreen) -> CGPoint? = { _, _ in nil }
    /// The text of an earlier capture has been read: its house may still be corrected.
    var onSettle: (Int, CaptureFeatures) -> Void = { _, _ in }
    var notify: (String) -> Void = { _ in }
    private let permission: () -> Bool
    @Published private(set) var permitted: Bool
    @Published private(set) var failedHotkeys: Set<CaptureAction> = []

    init(support: URL, defaults: UserDefaults = .standard, permission: @escaping () -> Bool = { ScreenGrab.permitted }) {
        self.defaults = defaults
        self.permission = permission
        permitted = permission()
        hotkeys = HotkeyStore(defaults: defaults)
        history = CaptureHistory(directory: support.appendingPathComponent("Captures", isDirectory: true), defaults: defaults)
    }

    // After-capture behaviour; the editor opens unless it was switched off.
    var showEditor: Bool {
        get { defaults.object(forKey: "captureShowEditor") as? Bool ?? true }
        set { objectWillChange.send(); defaults.set(newValue, forKey: "captureShowEditor") }
    }

    var autoCopy: Bool {
        get { defaults.bool(forKey: "captureAutoCopy") }
        set { objectWillChange.send(); defaults.set(newValue, forKey: "captureAutoCopy") }
    }

    var autoSave: Bool {
        get { defaults.bool(forKey: "captureAutoSave") }
        set { objectWillChange.send(); defaults.set(newValue, forKey: "captureAutoSave") }
    }

    /// On unless switched off: a capture becomes a building however its editor is closed, and at once when no
    /// editor opens. Off: only through the editor's button.
    var autoAdd: Bool {
        get { defaults.object(forKey: "captureAutoAdd") as? Bool ?? true }
        set { objectWillChange.send(); defaults.set(newValue, forKey: "captureAutoAdd") }
    }

    var effect: SuckEffect {
        get { SuckEffect(rawValue: defaults.string(forKey: "captureSuckEffect") ?? "") ?? .direct }
        set { objectWillChange.send(); defaults.set(newValue.rawValue, forKey: "captureSuckEffect") }
    }

    var folder: URL? {
        get { defaults.string(forKey: "captureFolder").map { URL(fileURLWithPath: $0, isDirectory: true) } }
        set { objectWillChange.send(); defaults.set(newValue?.path, forKey: "captureFolder") }
    }

    func registerHotkeys() {
        center.register(hotkeys) { [weak self] action in self?.perform(action) }
        failedHotkeys = center.failed
    }

    func setShortcut(_ shortcut: Shortcut?, for action: CaptureAction) -> Bool {
        objectWillChange.send()
        let changed = hotkeys.set(shortcut, for: action)
        // ✕ clears without a recording session, so nothing else would drop the old registration.
        if changed && !recordingShortcut { registerHotkeys() }
        return changed
    }

    /// Hotkeys stay silent while a new combination is being typed.
    func recording(_ on: Bool) {
        recordingShortcut = on
        if on { center.pause() } else { registerHotkeys() }
    }

    func refreshPermission() {
        let now = permission()
        if now != permitted { permitted = now }
    }

    func perform(_ action: CaptureAction) {
        guard !busy, !overlay.isActive else { return }
        refreshPermission()
        guard permitted else { return explainPermission() }
        // Read before Sprout comes forward for the overlay.
        let front = NSWorkspace.shared.frontmostApplication
        let pointer = NSEvent.mouseLocation
        let under = NSScreen.screens.first { NSMouseInRect(pointer, $0.frame, false) } ?? NSScreen.main
        let screens = action == .fullscreen ? [under].compactMap { $0 } : NSScreen.screens
        guard !screens.isEmpty else { return }
        busy = true
        var frozen = [(screen: NSScreen, image: CGImage)]()
        var pending = screens.count
        for screen in screens {
            ScreenGrab.rect(ScreenGrab.globalFrame(of: screen)) { [weak self] image in
                if let image { frozen.append((screen, image)) }
                pending -= 1
                guard pending == 0, let self else { return }
                self.busy = false
                guard !frozen.isEmpty else { return self.notify(say("화면을 찍지 못했어요. 화면 기록 권한을 확인해 주세요.")) }
                self.choose(action, frozen: frozen, front: front)
            }
        }
    }

    private func choose(_ action: CaptureAction, frozen: [(screen: NSScreen, image: CGImage)], front: NSRunningApplication?) {
        if action == .fullscreen, let shot = frozen.first {
            let scale = CGFloat(shot.image.width) / max(1, shot.screen.frame.width)
            // The app seen most on this display, not the one that happened to be in front.
            let owners = WindowShare.shares(of: ScreenGrab.globalFrame(of: shot.screen),
                                            in: CaptureOverlay.candidates().map { ($0.pid, $0.bounds) })
            return finish(action, Sketch(image: shot.image, scale: scale), frame: CGRect(x: 0, y: 0, width: 1, height: 1),
                          on: shot.screen, owners: owners, front: front)
        }
        overlay.begin(action == .window ? .window : .area, frozen: frozen) { [weak self] selection in
            guard let self else { return }
            guard let selection else {
                front?.activate(options: [])
                return
            }
            if let window = selection.window {
                ScreenGrab.window(window.id) { image in
                    guard let image else { return self.notify(say("창을 찍지 못했어요.")) }
                    self.finish(action, Sketch(image: image, scale: selection.scale), frame: selection.frame, on: selection.screen,
                                owners: selection.owners, front: front)
                }
            } else if let image = selection.image {
                self.finish(action, Sketch(image: image, scale: selection.scale), frame: selection.frame, on: selection.screen,
                            owners: selection.owners, front: front)
            }
        }
    }

    /// `frame`: the capture on `screen`, 0...1 from its top-left corner. `owners`: how much of it each app's
    /// windows fill, by process.
    private func finish(_ action: CaptureAction, _ sketch: Sketch, frame: CGRect, on screen: NSScreen?, owners: [pid_t: Double],
                        front: NSRunningApplication?) {
        didCapture()
        // Only the kind of content leaves this line: no app name, process or window title is kept.
        let shares = owners.reduce(into: [ContentCategory: Double]()) {
            $0[ContentCategory(bundleID: NSRunningApplication(processIdentifier: $1.key)?.bundleIdentifier), default: 0] += $1.value
        }
        let shot = CaptureFeatures(colors: CaptureFeatures.colors(rgba: sketch.image.thumbnailRGBA), x: frame.midX, y: frame.midY,
                                   area: frame.width * frame.height, shares: shares)
        let material = Material(shot: shot, image: sketch.image, scale: sketch.scale)
        // Where it was taken, in screen points: without an editor the picture leaves for the town from there.
        let display = (screen ?? NSScreen.main)?.frame ?? .zero
        let taken = CGRect(x: display.minX + frame.minX * display.width, y: display.maxY - frame.maxY * display.height,
                           width: frame.width * display.width, height: frame.height * display.height)
        if action == .text {
            if autoAdd {
                add(material, picture: sketch.image, from: taken, copyText: true)
            } else {
                ScreenGrab.read(sketch.image, scale: sketch.scale) { [weak self] lines, _ in
                    self?.copyText(lines)
                }
            }
            front?.activate(options: [])
            return
        }
        if autoCopy { Clipboard.copy(sketch.image, pointSize: sketch.pointSize) }
        if autoSave { notify(save(sketch.image, askingForFolder: false)) }
        if showEditor { edit(sketch, material: material) } else {
            if autoAdd { add(material, picture: sketch.image, from: taken) }
            front?.activate(options: [])
        }
        // shortcut: PNG encoding runs on the main thread once the editor is up, move it to a queue if large displays stutter.
        DispatchQueue.main.async { [history] in history.add(sketch.image) }
    }

    private func copyText(_ lines: [TextLine]) {
        let text = lines.map(\.text).joined(separator: "\n")
        if text.isEmpty { notify(say("읽을 글자를 찾지 못했어요")) } else {
            Clipboard.copy(text)
            notify(say("글자 {0}자를 클립보드에 복사했어요", text.count))
        }
    }

    private func add(_ material: Material, picture: CGImage, from rect: CGRect, copyText: Bool = false) {
        material.classify { [weak self] shot in
            guard let self else { return }
            let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, effect = self.effect
            let serial = self.onCapture(shot)
            // Text the user asked for is copied even when the town could not take the capture.
            let built = serial > 0
            if built, let screen = NSScreen.screens.first(where: { $0.frame.contains(CGPoint(x: rect.midX, y: rect.midY)) }) ?? NSScreen.main {
                SuckOverlay.play(picture, from: rect, to: self.landing(serial, screen) ?? Self.rest(on: screen), on: screen,
                                 effect: effect, reduceMotion: still)
            }
            let settles = built && shot.awaitsText
            guard settles || copyText else { return }
            // A text capture shares one OCR pass with the clipboard.
            DispatchQueue.global(qos: .userInitiated).async {
                let (lines, pixels) = ScreenGrab.recognize(material.image, scale: material.scale)
                let result = shot.reading(lines, pixels: pixels)
                DispatchQueue.main.async {
                    if settles { self.onSettle(serial, result) }
                    if copyText { self.copyText(lines) }
                }
            }
        }
    }

    /// Where a picture goes on a display that is not showing the town.
    private static func rest(on screen: NSScreen) -> CGPoint {
        CGPoint(x: screen.frame.minX + screen.frame.width * 0.3, y: screen.frame.minY + screen.frame.height * 0.3)
    }

    /// Plays the chosen effect with a made-up picture, from the middle of the settings window.
    func previewEffect() {
        guard let window = NSApp.keyWindow, let screen = window.screen else { return }
        SuckOverlay.play(Screenshots.fakeScreen(Screenshots.examples[1], width: 720, height: 450),
                         from: CGRect(x: window.frame.midX - 180, y: window.frame.midY - 112, width: 360, height: 225),
                         to: Self.rest(on: screen), on: screen, effect: effect,
                         reduceMotion: NSWorkspace.shared.accessibilityDisplayShouldReduceMotion)
    }

    /// `material` is nil for a capture reopened from the history: it was offered to the town once already.
    func edit(_ sketch: Sketch, material: Material? = nil) {
        let window = EditorWindow(sketch, adding: material == nil ? .never : autoAdd ? .always : .button,
                                  save: { [weak self] in self?.save($0, askingForFolder: true) ?? "" },
                                  pin: { [weak self] in self?.pin($0) },
                                  add: { [weak self] picture, rect in
                                      if let material { self?.add(material, picture: picture, from: rect) }
                                  })
        editors.removeAll { !$0.isVisible }
        editors.append(window)
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
    }

    func reopen(_ url: URL) {
        guard let image = CGImage.load(url) else { return notify(say("기록에서 이 캡처를 열지 못했어요.")) }
        edit(Sketch(image: image, scale: NSScreen.main?.backingScaleFactor ?? 2))
    }

    func pin(_ sketch: Sketch) {
        let pin = PinWindow(sketch) { [weak self] closed in self?.pins.removeAll { $0 === closed } }
        pins.append(pin)
        pin.orderFrontRegardless()
    }

    func chooseFolder() -> URL? {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.prompt = say("여기에 저장")
        panel.directoryURL = folder ?? FileManager.default.urls(for: .picturesDirectory, in: .userDomainMask).first
        guard panel.runModal() == .OK, let url = panel.url else { return nil }
        folder = url
        return url
    }

    /// Writes a PNG into the chosen folder and returns what to tell the user.
    func save(_ image: CGImage, askingForFolder: Bool) -> String {
        guard let folder = folder ?? (askingForFolder ? chooseFolder() : nil) else {
            return askingForFolder ? say("저장하지 않았어요") : say("저장할 폴더를 캡처 탭에서 골라 주세요")
        }
        let name = DateFormatter()
        name.dateFormat = "yyyy-MM-dd HH.mm.ss"
        name.locale = Locale(identifier: "en_US_POSIX")
        let base = "Sprout \(name.string(from: Date()))"
        // Two captures in one second get a suffix instead of replacing each other.
        let url = (0...99).lazy.map { folder.appendingPathComponent($0 == 0 ? "\(base).png" : "\(base) \($0).png") }
            .first { !FileManager.default.fileExists(atPath: $0.path) }
        guard let url, let png = image.png else { return say("저장하지 못했어요") }
        do {
            try png.write(to: url, options: .withoutOverwriting)
            return say("{0} 저장", url.lastPathComponent)
        } catch {
            return say("저장하지 못했어요: {0}", error.localizedDescription)
        }
    }

    private func explainPermission() {
        ScreenGrab.request()
        let alert = NSAlert()
        alert.messageText = say("화면 기록 권한이 필요해요")
        alert.informativeText = [say("시스템 설정 › 개인정보 보호 및 보안 › 화면 및 시스템 오디오 녹화에서 Sprout을 켠 뒤, Sprout을 종료했다가 다시 열어 주세요."),
                                 say("같은 이름의 예전 항목이 남아 있으면 지우고 지금 실행 중인 앱을 다시 추가해 주세요."),
                                 say("캡처한 화면은 이 Mac 밖으로 나가지 않아요.")].joined(separator: "\n")
        alert.addButton(withTitle: say("시스템 설정 열기"))
        alert.addButton(withTitle: say("닫기"))
        NSApp.activate(ignoringOtherApps: true)
        if alert.runModal() == .alertFirstButtonReturn { ScreenGrab.openSettings() }
    }
}

/// Screen Recording state with the way to grant it, wherever capturing is explained.
struct CapturePermission: View {
    @ObservedObject var capture: CaptureController

    var body: some View {
        if capture.permitted {
            Label(say("화면 기록 허용됨"), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
        } else {
            Label(say("화면 기록 권한 필요"), systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
            Button(say("화면 기록 권한 열기")) {
                ScreenGrab.request()
                ScreenGrab.openSettings()
            }
            Button(say("다시 확인"), action: capture.refreshPermission)
        }
    }
}

struct CaptureTab: View {
    @ObservedObject var capture: CaptureController
    @ObservedObject var history: CaptureHistory

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    CapturePermission(capture: capture)
                    Spacer()
                    ForEach(CaptureAction.allCases) { action in
                        Button(action.title) { capture.perform(action) }
                    }
                }
                if !capture.permitted {
                    Text(say("화면 및 시스템 오디오 녹화에서 Sprout을 켠 뒤 Sprout을 다시 실행해야 적용돼요. 새 빌드로 바꾼 뒤에는 예전 항목을 지우고 다시 허용해 주세요."))
                        .foregroundStyle(.secondary)
                }
                Text(say("캡처도 타자나 클릭처럼 마을을 키워요. 캡처를 마을에 보내면 그림이 공사 중인 집으로 빨려 들어가고, 집이 캡처를 닮은 모습이 돼요. 절반이 안 된 집이 없으면 다음 집이 그 모습으로 지어져요. 캡처에 담긴 내용(코딩·문서·표·채팅·그림·영상)이 집의 종류를, 화면의 색이 벽과 지붕을, 캡처한 크기가 집의 크기를, 캡처한 자리가 문 위치를 정해요. 글자를 더 봐야 하면 이 Mac에서 읽어 공사 중에 고쳐요. 마을에는 이 값만 남고 사진은 저장하지 않아요."))
                    .foregroundStyle(.secondary)
                Divider()
                Text(say("단축키")).font(.headline)
                Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 8) {
                    ForEach(CaptureAction.allCases) { action in
                        GridRow {
                            Text(action.title)
                            ShortcutRecorder(shortcut: capture.hotkeys.shortcut(for: action),
                                             onChange: { capture.setShortcut($0, for: action) }, onRecording: capture.recording)
                                .frame(width: 170, height: 26)
                            if capture.failedHotkeys.contains(action) {
                                Text(say("등록하지 못했어요. 다른 조합을 써 주세요.")).foregroundStyle(.orange)
                            } else {
                                Text("")
                            }
                        }
                    }
                }
                Text(say("칸을 누르고 조합을 누르면 저장돼요. ✕나 Delete로 지우고 Esc로 그만둬요. macOS 기본 스크린샷 단축키와 같은 조합을 쓰려면 시스템 설정 › 키보드 › 키보드 단축키 › 스크린샷에서 먼저 꺼 주세요."))
                    .foregroundStyle(.secondary)
                Divider()
                Text(say("캡처한 뒤")).font(.headline)
                HStack(spacing: 18) {
                    Toggle(say("편집기 열기"), isOn: Binding(get: { capture.showEditor }, set: { capture.showEditor = $0 }))
                    Toggle(say("클립보드에 복사"), isOn: Binding(get: { capture.autoCopy }, set: { capture.autoCopy = $0 }))
                    Toggle(say("폴더에 저장"), isOn: Binding(get: { capture.autoSave }, set: { capture.autoSave = $0 }))
                }
                Toggle(say("캡처를 자동으로 마을에 보내기"), isOn: Binding(get: { capture.autoAdd }, set: { capture.autoAdd = $0 }))
                Text(capture.autoAdd
                     ? (capture.showEditor ? say("편집기를 완료 · 닫기 · Esc 어느 쪽으로 닫아도 마을로 보내요.") : say("캡처하자마자 캡처한 자리에서 마을로 빨려 들어가요."))
                     : (capture.showEditor ? say("꺼 두면 편집기에서 「마을에 보내기」를 누른 캡처만 집의 모습이 돼요. 그냥 닫으면 보내지 않아요.") : say("편집기를 열지 않으면 켜야 캡처를 닮은 집이 지어져요.")))
                    .foregroundStyle(capture.autoAdd || capture.showEditor ? Color.secondary : Color.orange)
                HStack {
                    Picker(say("빨려 들어가는 연출"), selection: Binding(get: { capture.effect }, set: { capture.effect = $0 })) {
                        ForEach(SuckEffect.allCases) { Text($0.title).tag($0) }
                    }
                    .fixedSize()
                    Button(say("미리 보기"), action: capture.previewEffect)
                    Text(say("동작 줄이기가 켜져 있으면 옅어지기만 해요.")).foregroundStyle(.secondary)
                }
                HStack {
                    Button(say("저장 폴더 선택…")) { _ = capture.chooseFolder() }
                    Text(capture.folder?.path ?? say("아직 고르지 않았어요. 처음 저장할 때 물어봐요."))
                        .foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                }
                Divider()
                HStack {
                    Text(say("캡처 기록")).font(.headline)
                    Stepper(say("최근 {0}장 보관", history.cap), value: Binding(get: { history.cap }, set: { history.cap = $0 }), in: 0...50)
                        .fixedSize()
                    Spacer()
                    Button(say("기록 지우기"), action: history.clear).disabled(history.items.isEmpty)
                }
                Text(say("기록은 다시 열어 보려고 이 Mac의 Sprout 폴더에만 원본 그대로 보관해요. 0장으로 두면 보관하지 않아요."))
                    .foregroundStyle(.secondary)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 10)], spacing: 10) {
                    ForEach(history.items, id: \.self) { url in
                        Button { capture.reopen(url) } label: {
                            HistoryThumbnail(url: url).frame(height: 96)
                        }
                        .buttonStyle(.plain)
                        .help(say("편집기에서 열기"))
                        .accessibilityLabel(say("캡처 다시 열기"))
                    }
                }
            }
            .padding(.vertical, 6)
        }
        .onAppear(perform: capture.refreshPermission)
    }
}

private struct HistoryThumbnail: View {
    let url: URL

    var body: some View {
        // Decoded at thumbnail size, never the full picture.
        let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 400] as CFDictionary
        let image = CGImageSourceCreateWithURL(url as CFURL, nil).flatMap { CGImageSourceCreateThumbnailAtIndex($0, 0, options) }
        ZStack {
            Color(red: 0.10, green: 0.13, blue: 0.23)
            if let image {
                Image(decorative: image, scale: 1).resizable().aspectRatio(contentMode: .fit)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 6))
    }
}
