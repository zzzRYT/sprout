import AppKit
import SproutTown
import SwiftUI

/// One open capture: the picture, its marks and what can be done with them.
@MainActor
final class EditorModel: ObservableObject {
    @Published private(set) var sketch: Sketch
    @Published var tool = Tool.arrow
    @Published var color = Color(red: 0.89, green: 0.23, blue: 0.27)
    @Published private(set) var status: String?
    private var undoStack: [Sketch] = []
    private var statusReset: DispatchWorkItem?
    private let save: (CGImage) -> String
    private let pin: (Sketch) -> Void
    /// How this capture can become a building: not at all (reopened from the history), by the button, or
    /// however the window is closed.
    enum Adding { case never, button, always }
    let adding: Adding
    /// Closes the window; true sends the capture to the town.
    var leave: (Bool) -> Void = { _ in }
    weak var canvas: CanvasView?

    init(_ sketch: Sketch, adding: Adding = .never, save: @escaping (CGImage) -> String, pin: @escaping (Sketch) -> Void) {
        self.sketch = sketch
        self.adding = adding
        self.save = save
        self.pin = pin
    }

    var canUndo: Bool { !undoStack.isEmpty }
    var cgColor: CGColor { NSColor(color).usingColorSpace(.sRGB)?.cgColor ?? NSColor.systemRed.cgColor }

    func add(_ mark: Mark) {
        undoStack.append(sketch)
        sketch.marks.append(mark)
    }

    func crop(to rect: CGRect) {
        guard let cut = sketch.cropped(to: rect) else { return }
        undoStack.append(sketch)
        sketch = cut
    }

    func undo() {
        if let last = undoStack.popLast() { sketch = last }
    }

    func copy() {
        guard let image = sketch.flattened() else { return }
        Clipboard.copy(image, pointSize: sketch.pointSize)
        tell(say("클립보드에 복사했어요"))
    }

    func saveImage() {
        if let image = sketch.flattened() { tell(save(image)) }
    }

    /// The picture as edited, the way the share sheet takes it.
    var shared: NSImage? { sketch.flattened().map { NSImage(cgImage: $0, size: sketch.pointSize) } }

    /// macOS's own share sheet, opened under the toolbar's right end. Sharing leaves the editor open.
    func share() {
        guard let shared, let canvas else { return }
        NSSharingServicePicker(items: [shared])
            .show(relativeTo: CGRect(x: canvas.bounds.maxX - 150, y: 0, width: 1, height: 1), of: canvas, preferredEdge: .maxY)
    }

    func pinImage() {
        guard let image = sketch.flattened() else { return }
        pin(Sketch(image: image, scale: sketch.scale))
    }

    func recogniseText() {
        tell(say("글자를 읽는 중…"))
        ScreenGrab.read(sketch.image, scale: sketch.scale) { [weak self] lines, _ in
            let text = lines.map(\.text).joined(separator: "\n")
            if text.isEmpty { self?.tell(say("읽을 글자를 찾지 못했어요")) } else {
                Clipboard.copy(text)
                self?.tell(say("글자 {0}자를 복사했어요", text.count))
            }
        }
    }

    private func tell(_ text: String) {
        status = text
        statusReset?.cancel()
        let reset = DispatchWorkItem { [weak self] in self?.status = nil }
        statusReset = reset
        DispatchQueue.main.asyncAfter(deadline: .now() + 4, execute: reset)
    }
}

struct EditorView: View {
    @ObservedObject var model: EditorModel
    private let ink = Color(red: 0.10, green: 0.13, blue: 0.23)
    private let gold = Color(red: 1, green: 0.84, blue: 0.46)

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Picker(say("도구"), selection: $model.tool) {
                    ForEach(Tool.allCases) { tool in
                        Image(systemName: tool.symbol).help(tool.title).accessibilityLabel(tool.title).tag(tool)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 252)
                ColorPicker(say("색"), selection: $model.color, supportsOpacity: false).labelsHidden()
                Button(action: model.undo) { Image(systemName: "arrow.uturn.backward") }
                    .keyboardShortcut("z", modifiers: .command).disabled(!model.canUndo).help(say("되돌리기 ⌘Z"))
                    .accessibilityLabel(say("되돌리기"))
                Spacer(minLength: 8)
                Text(model.status ?? "\(model.sketch.image.width) × \(model.sketch.image.height)")
                    .font(.callout.monospacedDigit()).foregroundStyle(model.status == nil ? Color.white.opacity(0.6) : gold)
                    .lineLimit(1).help(model.status ?? "")
                HStack(spacing: 10) {
                    Button(say("글자 복사"), action: model.recogniseText).help(say("사진 속 글자를 읽어 클립보드에 복사해요"))
                    Button(say("고정"), action: model.pinImage).help(say("항상 위에 떠 있는 창으로 고정해요"))
                    Button(say("저장"), action: model.saveImage).keyboardShortcut("s", modifiers: .command).help(say("저장 ⌘S"))
                    Button(action: model.share) { Image(systemName: "square.and.arrow.up") }
                        .help(say("공유: AirDrop, 메시지, 메일 등으로 보내요")).accessibilityLabel(say("공유"))
                    Button(action: model.copy) { Text(say("복사하기")).bold() }
                        .keyboardShortcut("c", modifiers: .command).help(say("복사 ⌘C")).tint(gold)
                    if model.adding == .button {
                        Button { model.leave(true) } label: { Label(say("마을에 보내기"), systemImage: "house.fill").bold() }
                            .keyboardShortcut(.return, modifiers: .command).buttonStyle(.borderedProminent).tint(gold)
                            .help(say("이 캡처를 닮은 집을 지어요 ⌘↩. 그냥 닫으면 보내지 않아요."))
                    } else if model.adding == .always {
                        Button { model.leave(true) } label: { Text(say("완료")).bold() }
                            .keyboardShortcut(.return, modifiers: .command).buttonStyle(.borderedProminent).tint(gold)
                            .help(say("닫으면 마을로 보내요 ⌘↩"))
                    }
                }
                .fixedSize()
            }
            .padding(.horizontal, 12).padding(.vertical, 9)
            Rectangle().fill(gold).frame(height: 2)
            CanvasHost(model: model)
        }
        .background(ink)
        .environment(\.colorScheme, .dark)
    }
}

private struct CanvasHost: NSViewRepresentable {
    @ObservedObject var model: EditorModel

    func makeNSView(context: Context) -> CanvasView {
        let canvas = CanvasView(model: model)
        model.canvas = canvas
        return canvas
    }
    func updateNSView(_ view: CanvasView, context: Context) { view.refresh() }
}

/// Shows the picture fitted into the window. Marks are stored in image pixels, so the fit never changes them.
final class CanvasView: NSView, NSTextFieldDelegate {
    private let model: EditorModel
    private var cache: (marks: [Mark], source: CGImage, image: CGImage?)?
    private var draft: Mark?
    private var field: NSTextField?
    private var fieldPoint = CGPoint.zero

    init(model: EditorModel) {
        self.model = model
        super.init(frame: .zero)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel(say("캡처 편집 영역"))
    }

    required init?(coder: NSCoder) { fatalError() }

    override var isFlipped: Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .crosshair) }

    func refresh() {
        needsDisplay = true
    }

    /// Where the picture sits in the view: fitted, centred, never enlarged past one pixel per point.
    var fit: CGRect {
        let sketch = model.sketch
        let w = CGFloat(sketch.image.width), h = CGFloat(sketch.image.height)
        let area = bounds.insetBy(dx: 16, dy: 16)
        guard w > 0, h > 0, area.width > 0, area.height > 0 else { return .zero }
        let zoom = min(area.width / w, area.height / h, 1)
        return CGRect(x: bounds.midX - w * zoom / 2, y: bounds.midY - h * zoom / 2, width: w * zoom, height: h * zoom)
    }

    private func imagePoint(_ event: NSEvent) -> CGPoint {
        let p = convert(event.locationInWindow, from: nil), fit = fit
        let sketch = model.sketch
        guard fit.width > 0 else { return .zero }
        let k = CGFloat(sketch.image.width) / fit.width
        return CGPoint(x: min(max(0, (p.x - fit.minX) * k), CGFloat(sketch.image.width)),
                       y: min(max(0, (p.y - fit.minY) * k), CGFloat(sketch.image.height)))
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let ctx = NSGraphicsContext.current?.cgContext else { return }
        let sketch = model.sketch
        // Flatten once per change, not once per mouse move.
        if cache?.marks != sketch.marks || cache?.source !== sketch.image {
            cache = (sketch.marks, sketch.image, sketch.flattened())
        }
        let fit = fit
        guard fit.width > 0, let image = cache?.image else { return }
        ctx.interpolationQuality = .high
        ctx.drawUpright(image, in: fit)
        guard let draft else { return }
        ctx.saveGState()
        ctx.clip(to: fit)
        ctx.translateBy(x: fit.minX, y: fit.minY)
        ctx.scaleBy(x: fit.width / CGFloat(sketch.image.width), y: fit.width / CGFloat(sketch.image.width))
        if model.tool == .crop {
            ctx.setFillColor(NSColor(srgbRed: 0.06, green: 0.08, blue: 0.16, alpha: 0.55).cgColor)
            ctx.addRect(CGRect(x: 0, y: 0, width: sketch.image.width, height: sketch.image.height))
            ctx.addRect(draft.rect)
            ctx.fillPath(using: .evenOdd)
        }
        sketch.draw(draft, in: ctx)
        ctx.restoreGState()
    }

    override func mouseDown(with event: NSEvent) {
        commitText()
        let point = imagePoint(event)
        let tool = model.tool, color = model.cgColor
        if tool == .text { return beginText(at: point, viewPoint: convert(event.locationInWindow, from: nil), color: color) }
        let shape: Mark.Shape = [.arrow: .arrow, .rectangle: .rectangle, .highlight: .highlight, .pixelate: .pixelate][tool] ?? .rectangle
        draft = Mark(shape: shape, start: point, end: point,
                     color: tool == .highlight ? NSColor(srgbRed: 1, green: 0.9, blue: 0.2, alpha: 1).cgColor
                         : tool == .crop ? NSColor(srgbRed: 1, green: 0.84, blue: 0.46, alpha: 1).cgColor : color)
    }

    override func mouseDragged(with event: NSEvent) {
        draft?.end = imagePoint(event)
        needsDisplay = true
    }

    override func mouseUp(with event: NSEvent) {
        guard let mark = draft else { return }
        draft = nil
        needsDisplay = true
        // A click without a drag leaves nothing behind.
        guard hypot(mark.end.x - mark.start.x, mark.end.y - mark.start.y) >= 3 else { return }
        if model.tool == .crop { model.crop(to: mark.rect) } else { model.add(mark) }
    }

    private func beginText(at point: CGPoint, viewPoint: CGPoint, color: CGColor) {
        let input = NSTextField(frame: CGRect(x: viewPoint.x, y: viewPoint.y, width: 260, height: 26))
        input.placeholderString = say("글자를 쓰고 Enter")
        input.delegate = self
        input.focusRingType = .none
        addSubview(input)
        window?.makeFirstResponder(input)
        field = input
        fieldPoint = point
    }

    func controlTextDidEndEditing(_ notification: Notification) { commitText() }

    private func commitText() {
        guard let input = field else { return }
        field = nil
        let text = input.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        // Not while the field is still reporting the end of its own editing.
        DispatchQueue.main.async { input.removeFromSuperview() }
        guard !text.isEmpty else { return }
        model.add(Mark(shape: .text(text), start: fieldPoint, end: fieldPoint, color: model.cgColor))
    }
}

/// The editor's window. Copying and saving leave it open. Closing it settles whether the capture becomes a
/// building; the marks are discarded either way and the untouched capture stays in the history.
@MainActor
final class EditorWindow: NSWindow, NSWindowDelegate {
    let model: EditorModel
    private let add: (CGImage, CGRect) -> Void
    private var leaving = false

    /// `add` receives the picture as edited and where it is on screen, when the capture goes to the town.
    init(_ sketch: Sketch, adding: EditorModel.Adding = .never, save: @escaping (CGImage) -> String, pin: @escaping (Sketch) -> Void,
         add: @escaping (CGImage, CGRect) -> Void = { _, _ in }) {
        model = EditorModel(sketch, adding: adding, save: save, pin: pin)
        self.add = add
        let visible = NSScreen.main?.visibleFrame.size ?? CGSize(width: 1280, height: 800)
        let size = CGSize(width: min(max(sketch.pointSize.width + 32, 960), visible.width * 0.9),
                          height: min(max(sketch.pointSize.height + 80, 420), visible.height * 0.9))
        super.init(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable],
                   backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        title = adding == .always ? say("Sprout 캡처  ·  닫으면 마을로") : say("Sprout 캡처")
        contentView = NSHostingView(rootView: EditorView(model: model))
        contentMinSize = CGSize(width: 960, height: 320)
        center()
        delegate = self
        model.leave = { [weak self] adding in self?.leave(adding: adding) }
    }

    private lazy var annotationEditor: AnnotationEditor = {
        let editor = AnnotationEditor(frame: .zero)
        editor.isFieldEditor = true
        editor.isRichText = false
        return editor
    }()

    func windowWillReturnFieldEditor(_ sender: NSWindow, to client: Any?) -> Any? {
        (client as? NSTextField)?.delegate is CanvasView ? annotationEditor : nil
    }

    override func cancelOperation(_ sender: Any?) { performClose(nil) }

    // The close button and Esc.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        leave(adding: model.adding == .always)
        return false
    }

    /// Every way out ends here, once. An added capture leaves for the town; any other fades where it is.
    func leave(adding: Bool) {
        guard !leaving else { return }
        leaving = true
        if adding, model.adding != .never, let picture = model.sketch.flattened() {
            let canvas = model.canvas
            let rect = canvas.flatMap { view in view.window.map { $0.convertToScreen(view.convert(view.fit, to: nil)) } } ?? frame
            orderOut(nil)
            add(picture, rect)
            close()
        } else {
            NSAnimationContext.runAnimationGroup({ context in
                context.duration = 0.16
                animator().alphaValue = 0
            }, completionHandler: { [weak self] in self?.close() })
        }
    }
}

extension Notification.Name {
    static let annotationPasted = Notification.Name("SproutAnnotationPasted")
}

/// Reports a paste into an annotation. The town counts it; the text stays here.
final class AnnotationEditor: NSTextView {
    override func paste(_ sender: Any?) { paste(from: .general) }

    func paste(from board: NSPasteboard) {
        let before = string
        guard readSelection(from: board, type: .string), string != before else { return }
        NotificationCenter.default.post(name: .annotationPasted, object: nil)
    }
}
