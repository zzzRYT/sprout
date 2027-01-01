import AppKit
import SproutTown
import SwiftUI

/// `Sprout --record-captures <dir>`: made-up screens go through the same colour analysis, text reading, mapping,
/// drawing, editor and settings views as real captures. Categories always come from the macOS 13 rules,
/// so image classification and dedicated buildings do not appear. No screen is read and the real town is not touched.
extension Screenshots {
    struct Example {
        let name: String
        /// How much of the capture each kind of content's windows fill, as the window list would report it.
        /// A browser or an unlisted app is `other`.
        let shares: [ContentCategory: Double]
        /// What the made-up screen shows. The recording reads it back with the real text recognition.
        let content: TextShape
        let background, accent: RGB
        /// Where on the display the capture was taken, 0...1 from the top-left.
        let frame: CGRect
    }

    static let examples = [
        Example(name: "editor-dark-large", shares: [.code: 1], content: .code, background: RGB(0.12, 0.13, 0.18), accent: RGB(0.30, 0.55, 0.95),
                frame: CGRect(x: 0.05, y: 0.05, width: 0.9, height: 0.9)),
        Example(name: "browser-article-medium", shares: [.other: 1], content: .prose, background: RGB(0.97, 0.97, 0.96), accent: RGB(0.90, 0.25, 0.20),
                frame: CGRect(x: 0.05, y: 0.1, width: 0.5, height: 0.6)),
        Example(name: "design-canvas-medium", shares: [.design: 1], content: .visual, background: RGB(0.95, 0.80, 0.45), accent: RGB(0.25, 0.65, 0.35),
                frame: CGRect(x: 0.5, y: 0.2, width: 0.45, height: 0.5)),
        Example(name: "messenger-chat-small", shares: [.chat: 1], content: .chat, background: RGB(0.62, 0.80, 0.62), accent: RGB(0.98, 0.80, 0.15),
                frame: CGRect(x: 0.75, y: 0.6, width: 0.2, height: 0.3)),
        Example(name: "notes-beside-chat-large", shares: [.document: 0.65, .chat: 0.25, .code: 0.1], content: .prose, background: RGB(0.93, 0.70, 0.72), accent: RGB(0.40, 0.40, 0.80),
                frame: CGRect(x: 0, y: 0, width: 0.7, height: 0.8)),
        Example(name: "browser-video-small", shares: [.other: 1], content: .visual, background: RGB(0.25, 0.45, 0.80), accent: RGB(0.20, 0.80, 0.40),
                frame: CGRect(x: 0.4, y: 0.4, width: 0.25, height: 0.3)),
        Example(name: "desktop-blank-small", shares: [:], content: .blank, background: RGB(0.90, 0.90, 0.90), accent: RGB(0.55, 0.55, 0.55),
                frame: CGRect(x: 0.1, y: 0.7, width: 0.2, height: 0.2)),
        Example(name: "browser-sheet-medium", shares: [.other: 0.8], content: .table, background: RGB(0.98, 0.97, 0.93), accent: RGB(0.95, 0.75, 0.20),
                frame: CGRect(x: 0.3, y: 0.1, width: 0.5, height: 0.5)),
        Example(name: "browser-code-medium", shares: [.other: 1], content: .code, background: RGB(0.15, 0.17, 0.16), accent: RGB(0.30, 0.75, 0.45),
                frame: CGRect(x: 0.2, y: 0.2, width: 0.4, height: 0.5)),
        Example(name: "two-windows-menu-small", shares: [.code: 0.46, .other: 0.43, .chat: 0.11], content: .other,
                background: RGB(0.93, 0.93, 0.94), accent: RGB(0.55, 0.35, 0.75), frame: CGRect(x: 0.4, y: 0.3, width: 0.3, height: 0.25)),
    ]

    private static let texts: [TextShape: [String]] = [
        .code: ["import Foundation", "struct Parcel { let number: Int }", "func settle(_ shares: [String: Double]) -> String? {",
                "    let top = shares.max { $0.value < $1.value }", "    guard let top, top.value >= 0.6 else { return nil }",
                "    return top.key", "}", "let lots = town.lots.filter { $0.isFree }", "for lot in lots { print(lot.id, lot.frame) }"],
        .prose: ["마을은 컴퓨터를 쓰는 만큼 조금씩 자라요.", "캡처한 화면을 닮은 집을 목수가 짓기 시작해요.",
                 "어떤 화면을 찍었는지에 따라 건물의 업종과 벽 색, 지붕이 달라져요.", "글자는 기기 안에서만 읽고, 마을에는 글자의 모양만 남겨요.",
                 "A capture shapes the house that is being built.", "오래 쓸수록 구역이 늘고, 호수와 장터가 하나씩 들어서요."],
        .other: ["새 폴더", "이름 바꾸기", "정보 가져오기", "복사", "붙여넣기", "보기 옵션", "정렬 기준", "Open", "Rename", "Duplicate"],
    ]
    private static let table = [["품목", "수량", "단가", "합계"], ["목재", "12", "3,500", "42,000"], ["벽돌", "240", "150", "36,000"],
                                ["기와", "96", "420", "40,320"], ["유리", "8", "6,200", "49,600"], ["못", "500", "12", "6,000"],
                                ["석회", "30", "900", "27,000"], ["밧줄", "14", "1,100", "15,400"]]
    private static let chat = [("민지", "회의 자료 올렸어요", "오후 2:11"), ("준호", "확인했어요, 고마워요", "오후 2:12"), ("민지", "3쪽 표만 다시 봐 주세요", "오후 2:14"),
                               ("서연", "저도 지금 볼게요", "오후 2:15"), ("준호", "숫자가 조금 달라요", "오후 2:19"), ("민지", "고쳐서 다시 올릴게요", "오후 2:21")]

    /// A window-like picture: a side bar, an accent block and made-up content of the example's kind.
    static func fakeScreen(_ example: Example, width: Int = 960, height: Int = 600) -> CGImage {
        let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        let color = { (c: RGB, shade: Double) in CGColor(srgbRed: c.r * shade, green: c.g * shade, blue: c.b * shade, alpha: 1) }
        let w = CGFloat(width), h = CGFloat(height), k = w / 960
        ctx.setFillColor(color(example.background, 1))
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        guard example.content != .blank else { return ctx.makeImage()! }
        if example.content == .visual {
            // A picture: no text, many colours.
            for i in 0..<220 {
                let t = Double(i), shade = 0.35 + 0.65 * (t * 0.618).truncatingRemainder(dividingBy: 1)
                ctx.setFillColor(color(i % 3 == 0 ? example.accent : example.background, shade))
                ctx.fillEllipse(in: CGRect(x: w * (t * 0.381).truncatingRemainder(dividingBy: 1) - 40 * k, y: h * (t * 0.273).truncatingRemainder(dividingBy: 1) - 40 * k,
                                           width: (30 + t.truncatingRemainder(dividingBy: 7) * 14) * k, height: (30 + t.truncatingRemainder(dividingBy: 5) * 16) * k))
            }
            return ctx.makeImage()!
        }
        ctx.setFillColor(color(example.background, 0.88))
        ctx.fill(CGRect(x: 0, y: 0, width: w * 0.16, height: h))
        ctx.setFillColor(color(example.accent, 1))
        ctx.fill(CGRect(x: w * 0.02, y: h * 0.82, width: w * 0.12, height: h * 0.1))
        ctx.fill(CGRect(x: w * 0.22, y: h * 0.06, width: w * 0.5, height: h * 0.06))

        let ink = example.background.r + example.background.g + example.background.b > 1.5 ? NSColor(white: 0.12, alpha: 1) : NSColor(white: 0.92, alpha: 1)
        let font = example.content == .code ? NSFont.monospacedSystemFont(ofSize: 16 * k, weight: .regular) : NSFont.systemFont(ofSize: 17 * k)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
        /// `x` and `top` as shares of the picture, from its top-left corner.
        func put(_ text: String, x: Double, top: Double) {
            NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: ink]).draw(at: CGPoint(x: w * x, y: h * (1 - top) - font.pointSize * 1.3))
        }
        switch example.content {
        case .table: for (r, row) in table.enumerated() { for (c, cell) in row.enumerated() { put(cell, x: 0.22 + Double(c) * 0.17, top: 0.1 + Double(r) * 0.085) } }
        case .chat: for (r, line) in chat.enumerated() {
                put(line.0, x: 0.22, top: 0.08 + Double(r) * 0.12)
                put(line.1, x: 0.22, top: 0.125 + Double(r) * 0.12)
                put(line.2, x: 0.78, top: 0.125 + Double(r) * 0.12)
            }
        default: for (r, line) in (texts[example.content] ?? []).enumerated() { put(line, x: 0.22, top: 0.1 + Double(r) * 0.075) }
        }
        NSGraphicsContext.restoreGraphicsState()
        return ctx.makeImage()!
    }

    /// The steps a real capture takes on macOS 13: colours from the thumbnail and the window shares at once, then
    /// the text read on this Mac where the windows did not settle the category.
    static func features(_ example: Example, pixelsPerPoint scale: CGFloat = 2) -> (first: CaptureFeatures, read: CaptureFeatures) {
        let image = fakeScreen(example, width: Int(480 * scale), height: Int(300 * scale))
        let first = CaptureFeatures(colors: CaptureFeatures.colors(rgba: image.thumbnailRGBA), x: example.frame.midX, y: example.frame.midY,
                                    area: example.frame.width * example.frame.height, shares: example.shares)
        var shape: TextShape?
        ScreenGrab.read(image, scale: scale) { lines, pixels in shape = TextShape.classify(lines, pixels: pixels) }
        while shape == nil { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
        return (first, first.reading(shape!))
    }

    static func captures(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        func write(_ image: CGImage?, _ name: String, enlarge: Int = 1) throws {
            guard let image, let ctx = CGContext(data: nil, width: image.width * enlarge, height: image.height * enlarge, bitsPerComponent: 8,
                                                 bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                                 bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw CocoaError(.fileWriteUnknown) }
            ctx.interpolationQuality = .none
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height))
            guard let png = ctx.makeImage()?.png else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent(name + ".png"))
        }

        // 1. The house each capture gives its looks to: at once from the windows, then corrected by its text while it goes up.
        let read = examples.map { features($0) }
        func house(_ shots: [CaptureFeatures]) -> (name: String, picture: PixelImage)? {
            let town = Village(key: Village.exampleKey)
            guard let landing = town.capture(CaptureFeatures.blend(shots[0])) else { return nil }
            for shot in shots.dropFirst() { _ = town.settle(shot: landing.shot, as: CaptureFeatures.blend(shot)) }
            return town.sample(landing.id).map { (town.building(landing.id)?.name ?? "", $0) }
        }
        var summary = "## 캡처 1장 → 집 1채의 모습\n\n| 캡처 | 창 겹침 | 바로 정한 모습 | 읽은 글자 형태 | 글자를 읽은 뒤 | 면적 | 1층 벽 / 2층 벽 | 지붕 | 장식 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
        for (i, example) in examples.enumerated() {
            let (first, text) = read[i], waits = first.awaitsText, last = waits ? text : first
            let plan = CaptureFeatures.blend(last), look = plan.look
            guard let draft = house([first]), let final = house(waits ? [first, text] : [first]) else { throw CocoaError(.fileWriteUnknown) }
            try write(fakeScreen(example), String(format: "%02d-%@-screen", i + 1, example.name))
            try write(TownView.cgImage(final.picture), String(format: "%02d-%@-building", i + 1, example.name), enlarge: 3)
            let shares = ContentCategory.allCases.compactMap { c in example.shares[c].map { "\(c.title) \(Int($0 * 100))%" } }.joined(separator: ", ")
            summary += "| \(example.name) | \(shares.isEmpty ? "창 없음" : shares) | \(draft.name) | \(waits ? text.shape?.rawValue ?? "-" : "읽지 않음") | **\(final.name) \(plan.tier.label)** | \(Int(last.area * 100))% | \(look.wall) / \(look.wall2 ?? "") | \(look.roof) | \((look.ornaments ?? []).map(\.title).joined(separator: ", ")) |\n"
        }
        // The same picture from a 1x display goes through the enlarging step.
        summary += "\n1배 화면에서 찍은 browser-code-medium의 글자 형태: \(features(examples[8], pixelsPerPoint: 1).read.shape?.rawValue ?? "-")\n"
        try summary.write(to: dir.appendingPathComponent("capture-buildings.md"), atomically: true, encoding: .utf8)

        // The editor is closed and its picture leaves for the building: every effect, Reduce Motion, and a plain close.
        // 30 frames a second on the town at twice its size, the editor's picture where a window would be.
        let start = Date(timeIntervalSince1970: 1_800_000_000 + 12 * 3600)
        let picture = fakeScreen(examples[1], width: 720, height: 450), zoom = 2
        let editor = CGRect(x: 380, y: 170, width: 420, height: 262)
        guard let coarse = picture.mosaic(columns: 40), let squares = picture.mosaic(columns: 16) else { throw CocoaError(.fileWriteUnknown) }
        func clip(_ name: String, effect: SuckEffect?, still: Bool = false) throws {
            let folder = dir.appendingPathComponent(name)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let town = Village(key: Village.exampleKey), camera = Camera()
            town.example()
            let view = town.picture(), lead = 0.5, travel = effect == nil ? 0.16 : still ? SuckEffect.fade : effect!.duration
            func draw(_ seconds: Double) -> PixelImage { view.frame(camera, width: 512, height: 320, at: start + seconds, dusk: false).image }
            _ = draw(0)
            var landing: Village.Landing?, site = CGPoint.zero
            for n in 0..<Int((lead + travel + 2.2) * 30) {
                let seconds = Double(n) / 30 - lead
                if effect != nil, seconds >= 0, landing == nil {
                    // A plain close leaves the town alone.
                    landing = town.capture(CaptureFeatures.blend(read[1].read))
                    _ = town.record([.capturing: 1], at: start)
                    _ = draw(lead + seconds)
                    let pixel = landing.flatMap { view.landing($0.id) } ?? (256, 160)
                    site = CGPoint(x: CGFloat(pixel.x * zoom), y: CGFloat((320 - pixel.y) * zoom))
                }
                guard let back = TownView.cgImage(draw(lead + seconds)),
                      let ctx = CGContext(data: nil, width: 512 * zoom, height: 320 * zoom, bitsPerComponent: 8, bytesPerRow: 0,
                                          space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw CocoaError(.fileWriteUnknown) }
                ctx.interpolationQuality = .none
                ctx.draw(back, in: CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height))
                if seconds < 0 {
                    // The editor still open: its toolbar and the picture.
                    ctx.setFillColor(CGColor(srgbRed: 0.10, green: 0.13, blue: 0.23, alpha: 1))
                    ctx.fill(editor.insetBy(dx: -12, dy: -12).union(CGRect(x: editor.minX - 12, y: editor.maxY, width: editor.width + 24, height: 40)))
                    ctx.setFillColor(SuckEffect.gold)
                    ctx.fill(CGRect(x: editor.minX - 12, y: editor.maxY + 10, width: editor.width + 24, height: 2))
                    ctx.interpolationQuality = .medium
                    ctx.draw(picture, in: editor)
                } else if let effect {
                    let sprites = still ? SuckEffect.fading(at: seconds, from: editor) : effect.sprites(at: seconds, from: editor, to: site)
                    SuckEffect.draw(sprites, picture: picture, mosaic: effect == .pixel ? squares : coarse, in: ctx)
                } else {
                    var gone = SuckEffect.fading(at: seconds, from: editor)
                    gone[0].opacity = CGFloat(max(0, 1 - seconds / travel))
                    SuckEffect.draw(gone, picture: picture, mosaic: coarse, in: ctx)
                }
                guard let png = ctx.makeImage()?.png else { throw CocoaError(.fileWriteUnknown) }
                try png.write(to: folder.appendingPathComponent(String(format: "f%03d.png", n)))
            }
        }
        for effect in SuckEffect.allCases { try clip("suck-\(effect.rawValue)", effect: effect) }
        try clip("suck-reduce-motion", effect: .direct, still: true)
        try clip("close-without-adding", effect: nil)

        // 2. The editor with one of every mark, and its flattened export.
        let red = CGColor(srgbRed: 0.89, green: 0.23, blue: 0.27, alpha: 1)
        var sketch = Sketch(image: fakeScreen(examples[1], width: 1440, height: 900), scale: 2)
        sketch.marks = [
            Mark(shape: .rectangle, start: CGPoint(x: 300, y: 80), end: CGPoint(x: 770, y: 200), color: red),
            Mark(shape: .arrow, start: CGPoint(x: 1050, y: 300), end: CGPoint(x: 800, y: 160), color: red),
            Mark(shape: .text("여기를 봐 주세요"), start: CGPoint(x: 1010, y: 310), end: CGPoint(x: 1010, y: 310), color: red),
            Mark(shape: .highlight, start: CGPoint(x: 310, y: 290), end: CGPoint(x: 790, y: 330), color: CGColor(srgbRed: 1, green: 0.9, blue: 0.2, alpha: 1)),
            Mark(shape: .pixelate, start: CGPoint(x: 860, y: 500), end: CGPoint(x: 1300, y: 710), color: red),
        ]
        try write(sketch.flattened(), "editor-export")
        for (name, adding) in [("editor-window", EditorModel.Adding.button), ("editor-window-auto-add", .always)] {
            let editor = EditorModel(sketch, adding: adding, save: { _ in "" }, pin: { _ in })
            try snapshot(NSHostingView(rootView: EditorView(model: editor)), size: CGSize(width: 900, height: 600), dark: true)
                .write(to: dir.appendingPathComponent(name + ".png"))
        }

        // 3. The capture tab before and after Screen Recording is allowed, with two made-up pictures in the history.
        // A throwaway store and settings domain: the real shortcuts, folder and history are neither read nor changed.
        let domain = "sprout-recording-\(UUID())"
        let support = FileManager.default.temporaryDirectory.appendingPathComponent(domain)
        defer {
            try? FileManager.default.removeItem(at: support)
            UserDefaults.standard.removePersistentDomain(forName: domain)
        }
        for (name, allowed) in [("capture-tab-permission-needed", false), ("capture-tab", true)] {
            let capture = CaptureController(support: support, defaults: UserDefaults(suiteName: domain)!, permission: { allowed })
            if allowed {
                for example in examples.prefix(2) {
                    capture.history.add(fakeScreen(example))
                    RunLoop.main.run(until: Date().addingTimeInterval(0.01))
                }
            }
            try snapshot(NSHostingView(rootView: CaptureTab(capture: capture, history: capture.history).padding(16)),
                         size: CGSize(width: 980, height: 640), dark: false)
                .write(to: dir.appendingPathComponent(name + ".png"))
        }
    }

    /// Lays a view out in an offscreen window and draws it with its own background.
    static func snapshot(_ view: NSView, size: CGSize, dark: Bool) throws -> Data {
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        window.contentView = view
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(2))
        window.displayIfNeeded()
        CATransaction.flush()
        guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds),
              let context = NSGraphicsContext(bitmapImageRep: bitmap) else { throw CocoaError(.fileWriteUnknown) }
        view.effectiveAppearance.performAsCurrentDrawingAppearance {
            context.cgContext.setFillColor(NSColor.windowBackgroundColor.cgColor)
            context.cgContext.fill(CGRect(x: 0, y: 0, width: bitmap.pixelsWide, height: bitmap.pixelsHigh))
        }
        view.cacheDisplay(in: view.bounds, to: bitmap)
        guard let png = bitmap.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
        return png
    }
}
