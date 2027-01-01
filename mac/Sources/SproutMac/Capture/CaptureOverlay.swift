import AppKit
import SproutTown

/// What the user picked on the frozen screen.
struct Selection {
    /// Rectangle on its display, 0...1 from the top-left corner.
    let frame: CGRect
    /// Cropped from the frozen picture; nil for a window, which is photographed on its own.
    let image: CGImage?
    let scale: CGFloat
    let window: (id: CGWindowID, pid: pid_t)?
    /// How much of the selection each app's windows fill, by process. The desktop belongs to nobody.
    let owners: [pid_t: Double]
    /// The display it was picked on.
    let screen: NSScreen?
}

/// One borderless window per display showing the picture taken a moment ago, so menus and hover states
/// stay as they were while a rectangle or a window is chosen.
@MainActor
final class CaptureOverlay {
    enum Mode { case area, window }

    struct Candidate {
        let id: CGWindowID
        let pid: pid_t
        /// Global display points, origin at the top-left of the main display.
        let bounds: CGRect
    }

    private var windows: [NSWindow] = []
    private var completion: ((Selection?) -> Void)?
    var isActive: Bool { !windows.isEmpty }

    /// Ordinary windows of other apps, front to back. Only ids, owners and bounds are read.
    static func candidates() -> [Candidate] {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        let own = ProcessInfo.processInfo.processIdentifier
        return list.compactMap { info in
            guard info[kCGWindowLayer as String] as? Int == 0, let id = info[kCGWindowNumber as String] as? CGWindowID,
                  let pid = info[kCGWindowOwnerPID as String] as? pid_t, pid != own,
                  let dictionary = info[kCGWindowBounds as String] as? [String: Any],
                  let bounds = CGRect(dictionaryRepresentation: dictionary as CFDictionary),
                  bounds.width >= 40, bounds.height >= 40, info[kCGWindowAlpha as String] as? Double ?? 1 > 0.05 else { return nil }
            return Candidate(id: id, pid: pid, bounds: bounds)
        }
    }

    func begin(_ mode: Mode, frozen: [(screen: NSScreen, image: CGImage)], completion: @escaping (Selection?) -> Void) {
        self.completion = completion
        // Read right after the freeze, so the windows are where the user sees them. An area needs them too:
        // whose windows it covers decides the trade.
        let candidates = Self.candidates()
        for (screen, image) in frozen {
            let window = OverlayWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
            window.level = .screenSaver
            window.isReleasedWhenClosed = false
            window.hasShadow = false
            window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            let origin = ScreenGrab.globalFrame(of: screen)
            let view = OverlayView(image: image, mode: mode, candidates: candidates.map { c in
                // Into this view's bottom-left coordinates.
                (c, CGRect(x: c.bounds.minX - origin.minX, y: origin.height - (c.bounds.minY - origin.minY) - c.bounds.height,
                           width: c.bounds.width, height: c.bounds.height))
            }) { [weak self] selection in self?.finish(selection) }
            window.contentView = view
            window.setFrame(screen.frame, display: true)
            window.makeKeyAndOrderFront(nil)
            window.makeFirstResponder(view)
            windows.append(window)
        }
        NSApp.activate(ignoringOtherApps: true)
        // The key window is the one under the pointer, so Esc and the crosshair work where the user is looking.
        windows.first { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) }?.makeKey()
    }

    private func finish(_ selection: Selection?) {
        windows.forEach { $0.orderOut(nil) }
        windows = []
        let done = completion
        completion = nil
        done?(selection)
    }
}

private final class OverlayWindow: NSWindow {
    override var canBecomeKey: Bool { true }
}

final class OverlayView: NSView {
    private let image: CGImage
    private let mode: CaptureOverlay.Mode
    private let candidates: [(window: CaptureOverlay.Candidate, frame: CGRect)]
    private let done: (Selection?) -> Void
    private var anchor: CGPoint?
    private(set) var selection: CGRect?
    private var hovered: Int?
    private let gold = NSColor(srgbRed: 1, green: 0.84, blue: 0.46, alpha: 1)

    init(image: CGImage, mode: CaptureOverlay.Mode, candidates: [(CaptureOverlay.Candidate, CGRect)], done: @escaping (Selection?) -> Void) {
        self.image = image
        self.mode = mode
        self.candidates = candidates.map { (window: $0.0, frame: $0.1) }
        self.done = done
        super.init(frame: .zero)
        setAccessibilityLabel(mode == .area ? say("캡처할 영역을 드래그하세요. Esc로 취소해요.") : say("캡처할 창을 클릭하세요. Esc로 취소해요."))
    }

    required init?(coder: NSCoder) { fatalError() }

    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .crosshair) }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .activeAlways, .inVisibleRect], owner: self, userInfo: nil))
    }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { done(nil) } else { super.keyDown(with: event) }
    }

    override func cancelOperation(_ sender: Any?) { done(nil) }

    override func mouseMoved(with event: NSEvent) {
        guard mode == .window else { return }
        let point = convert(event.locationInWindow, from: nil)
        let hit = candidates.firstIndex { $0.frame.contains(point) }
        if hit != hovered {
            hovered = hit
            needsDisplay = true
        }
    }

    override func mouseDown(with event: NSEvent) {
        mouseMoved(with: event)
        anchor = convert(event.locationInWindow, from: nil)
        selection = nil
    }

    override func mouseDragged(with event: NSEvent) {
        guard mode == .area, let anchor else { return }
        selection = Self.rect(from: anchor, to: convert(event.locationInWindow, from: nil), square: event.modifierFlags.contains(.shift))
            .intersection(bounds)
        needsDisplay = true
    }

    override func mouseUp(with event: NSEvent) {
        anchor = nil
        if mode == .window {
            guard let hovered else { return }
            let pick = candidates[hovered]
            done(Selection(frame: normalized(pick.frame.intersection(bounds)), image: nil, scale: scale,
                           window: (pick.window.id, pick.window.pid), owners: [pick.window.pid: 1], screen: window?.screen))
        } else if let selection, selection.width >= 4, selection.height >= 4 {
            done(Selection(frame: normalized(selection), image: crop(selection), scale: scale, window: nil,
                           owners: WindowShare.shares(of: selection, in: candidates.map { ($0.window.pid, $0.frame) }), screen: window?.screen))
        } else {
            // A click without a drag keeps the overlay open for another try.
            selection = nil
            needsDisplay = true
        }
    }

    private var scale: CGFloat { bounds.width > 0 ? CGFloat(image.width) / bounds.width : 1 }

    static func rect(from a: CGPoint, to b: CGPoint, square: Bool) -> CGRect {
        var width = b.x - a.x, height = b.y - a.y
        if square {
            let side = max(abs(width), abs(height))
            width = width < 0 ? -side : side
            height = height < 0 ? -side : side
        }
        return CGRect(x: min(a.x, a.x + width), y: min(a.y, a.y + height), width: abs(width), height: abs(height))
    }

    /// View points (origin bottom-left) to 0...1 from the top-left.
    func normalized(_ rect: CGRect) -> CGRect {
        guard bounds.width > 0, bounds.height > 0 else { return .zero }
        return CGRect(x: rect.minX / bounds.width, y: (bounds.height - rect.maxY) / bounds.height,
                      width: rect.width / bounds.width, height: rect.height / bounds.height)
    }

    func crop(_ rect: CGRect) -> CGImage? {
        let n = normalized(rect)
        return image.cropping(to: CGRect(x: n.minX * CGFloat(image.width), y: n.minY * CGFloat(image.height),
                                         width: n.width * CGFloat(image.width), height: n.height * CGFloat(image.height)).integral)
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let ctx = NSGraphicsContext.current?.cgContext else { return }
        ctx.interpolationQuality = .none
        ctx.draw(image, in: bounds)
        let focus = mode == .area ? selection : hovered.map { candidates[$0].frame }
        // Dim everything but the chosen part.
        ctx.setFillColor(NSColor(srgbRed: 0.06, green: 0.08, blue: 0.16, alpha: 0.45).cgColor)
        ctx.addRect(bounds)
        if let focus { ctx.addRect(focus) }
        ctx.fillPath(using: .evenOdd)
        guard let focus else {
            label(mode == .area ? say("드래그해서 영역 선택  ·  Shift 정사각형  ·  Esc 취소") : say("창을 클릭해서 캡처  ·  Esc 취소"),
                  at: CGPoint(x: bounds.midX, y: bounds.maxY - 90), centered: true)
            return
        }
        ctx.setStrokeColor(gold.cgColor)
        ctx.setLineWidth(2)
        ctx.stroke(focus.insetBy(dx: -1, dy: -1))
        label("\(Int(focus.width)) × \(Int(focus.height))", at: CGPoint(x: focus.minX, y: focus.minY - 26 < 4 ? focus.minY + 6 : focus.minY - 26),
              centered: false)
    }

    private func label(_ text: String, at point: CGPoint, centered: Bool) {
        let string = NSAttributedString(string: text, attributes: [
            .font: NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .semibold), .foregroundColor: gold,
        ])
        let size = string.size()
        let box = CGRect(x: (centered ? point.x - size.width / 2 : point.x) - 8, y: point.y, width: size.width + 16, height: size.height + 6)
        NSColor(srgbRed: 0.10, green: 0.12, blue: 0.21, alpha: 0.96).setFill()
        NSBezierPath(roundedRect: box, xRadius: 5, yRadius: 5).fill()
        string.draw(at: CGPoint(x: box.minX + 8, y: box.minY + 3))
    }
}
