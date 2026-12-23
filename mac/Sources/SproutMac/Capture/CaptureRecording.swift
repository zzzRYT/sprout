import AppKit
import SproutTown
import SwiftUI

/// `Sprout --record-captures <dir>`: made-up screens go through the same colour analysis, text reading, mapping,
/// renderer, editor and settings views as real captures. Categories always come from the macOS 13 rules,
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
        .prose: ["마을은 캡처를 할 때마다 조금씩 자라요.", "캡처 한 번에 자재가 모두 모이고, 목수가 새 건물을 짓기 시작해요.",
                 "어떤 화면을 찍었는지에 따라 건물의 업종과 벽 색, 지붕이 달라져요.", "글자는 기기 안에서만 읽고, 마을에는 글자의 모양만 남겨요.",
                 "Every capture orders one new building for the street.", "오래 쓸수록 거리는 길어지고, 큰 건물이 하나씩 들어서요."],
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

        // 1. What each capture builds: at once from the windows, then corrected by its text while under construction.
        let engine = PixelEngine()
        var now = Date(timeIntervalSince1970: 1_800_000_000 + 12 * 3600)
        var town = TownState(key: TownState.demoKey, now: now)
        let read = examples.map { features($0) }
        func names(_ design: Design) -> String { "\(design.displayName) \(design.size)" }
        var summary = "## 캡처 1장 → 건물 1채\n\n| 캡처 | 창 겹침 | 바로 착공 | 읽은 글자 형태 | 완공 때 확정 | 랜드마크 집계 | 면적 | 1층 벽 / 2층 벽 | 지붕 | 장식 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
        for (i, example) in examples.enumerated() {
            let shot = read[i]
            try write(fakeScreen(example), String(format: "%02d-%@-screen", i + 1, example.name))
            town.simulateCaptures([shot.first], at: now)
            let draft = town.buildings[i].design
            // Only a capture the windows left open is read; the others are final from the start.
            if shot.first.awaitsText { town.settle(serial: i + 1, as: shot.read, at: now + 1) }
            now += 400
            town.advance(to: now)
            let design = town.buildings[i].design, look = design.look, final = shot.first.awaitsText ? shot.read : shot.first
            let shares = ContentCategory.allCases.compactMap { c in example.shares[c].map { "\(c.title) \(Int($0 * 100))%" } }.joined(separator: ", ")
            summary += "| \(example.name) | \(shares.isEmpty ? "창 없음" : shares) | \(names(draft)) | \(shot.first.awaitsText ? shot.read.shape?.rawValue ?? "-" : "읽지 않음") | **\(names(design))** | \(final.countsForIdentity ? final.category.title : "세지 않음") | \(Int(final.area * 100))% | \(look?.wall ?? "") / \(look?.wall2 ?? "") | \(look?.roof ?? "") | \((look?.ornaments ?? []).map(\.title).joined(separator: ", ")) |\n"
        }
        let tally = town.perKind.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key.displayName < $1.key.displayName }
            .map { "\($0.key.displayName) \($0.value)" }.joined(separator: ", ")
        summary += "\n랜드마크 집계(확정한 캡처만): \(tally). 1등이 40% 이상이면 그 건물 이름이 붙은 거리가 돼요.\n"
        // The same picture from a 1x display goes through the enlarging step.
        summary += "\n1배 화면에서 찍은 browser-code-medium의 글자 형태: \(features(examples[8], pixelsPerPoint: 1).read.shape?.rawValue ?? "-")\n"
        try write(TownView.cgImage(engine.frame(town, at: now, width: 512, height: 320, dusk: false, reduceMotion: true)), "capture-town", enlarge: 3)
        for (i, example) in examples.enumerated() {
            try write(TownView.cgImage(engine.isolatedSprite(serial: i + 1)), String(format: "%02d-%@-building", i + 1, example.name), enlarge: 3)
        }

        // The detail each runner-up content adds, on the same building: one row per kind, one column per content.
        let ornaments: [ContentCategory?] = [nil, .code, .document, .table, .chat, .design, .media]
        let rows: [(ContentCategory, Double)] = [(.document, 0.2), (.code, 0.2), (.chat, 0.6), (.other, 0.05)]
        let sheet = CGContext(data: nil, width: 160 * 3 * ornaments.count, height: 192 * 3 * rows.count, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        sheet.interpolationQuality = .none
        summary += "\n## 2등 내용의 장식 (ornaments.png)\n\n2등 내용이 캡처의 30%를 채운 경우예요. 2층 벽은 강조색(rose)으로 바뀌어요. 열: 없음, 코딩(X자 목골), 문서(지붕창), 표(덧문), 채팅(창가 화분), 그림·디자인(붉은 목골), 사진·영상(파란 문). 행: "
        for (r, row) in rows.enumerated() {
            for (c, ornament) in ornaments.enumerated() {
                var one = TownState(key: TownState.demoKey, now: now)
                var shares = [row.0: 0.65]
                if let ornament, ornament != row.0 { shares[ornament] = 0.3 }
                one.simulateCaptures([CaptureFeatures(colors: [RGB(0.97, 0.97, 0.96), RGB(0.90, 0.25, 0.20)], x: 0.5, y: 0.5, area: row.1, shares: shares)], at: now)
                one.advance(to: now + 3600)
                _ = engine.frame(one, at: now + 3600, width: 512, height: 320, dusk: false, reduceMotion: true)
                if let sprite = TownView.cgImage(engine.isolatedSprite(serial: 1)) {
                    sheet.draw(sprite, in: CGRect(x: 480 * c, y: 576 * (rows.count - 1 - r), width: 480, height: 576))
                }
                if c == 0 { summary += "\(names(one.buildings[0].design))\(r == rows.count - 1 ? "." : ", ")" }
            }
        }
        summary += " 자기와 같은 내용의 칸은 장식 없이 그려요.\n"
        try write(sheet.makeImage(), "ornaments")
        try summary.write(to: dir.appendingPathComponent("capture-buildings.md"), atomically: true, encoding: .utf8)

        // The capture's text corrects its building while it is going up.
        // This one is a browser showing code: a cottage at first, a workshop once its text has been read.
        func frame(_ name: String, _ state: TownState, _ deliveries: [Delivery], after seconds: Double) throws {
            var state = state
            state.advance(to: now + seconds)
            try write(TownView.cgImage(engine.frame(state, deliveries: deliveries, at: now + seconds, width: 512, height: 320, dusk: false, reduceMotion: false)),
                      name, enlarge: 3)
        }
        let settling = now
        town.record(.material, at: now)
        let delivery = town.capture(read[8].first, at: now, arrivingAfter: SuckEffect.direct.duration, timedBy: engine), serial = town.buildings.count
        try frame("capture-settle-1-before", town, [delivery], after: 30)
        town.settle(serial: serial, as: read[8].read, at: now + 30)
        try frame("capture-settle-2-after", town, [delivery], after: 31)
        try frame("capture-settle-3-finished", town, [delivery], after: 400)

        // The editor is closed and its picture leaves for the lot: every effect, Reduce Motion, and a plain close.
        // 30 frames a second on the town at twice its size, the editor's picture where a window would be.
        now = settling + 500
        town.advance(to: now)
        let picture = fakeScreen(examples[1], width: 720, height: 450), zoom = 2
        let editor = CGRect(x: 380, y: 170, width: 420, height: 262)
        guard let coarse = picture.mosaic(columns: 40), let squares = picture.mosaic(columns: 16) else { throw CocoaError(.fileWriteUnknown) }
        func clip(_ name: String, effect: SuckEffect?, still: Bool = false) throws {
            let folder = dir.appendingPathComponent(name)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var state = town
            let lead = 0.5, travel = effect == nil ? 0.16 : still ? SuckEffect.fade : effect!.duration
            // A plain close orders nothing.
            state.record(.material, at: now)
            let run = effect.map { _ in state.capture(read[1].read, at: now + lead, arrivingAfter: travel, timedBy: engine) }
            _ = engine.frame(state, deliveries: run.map { [$0] } ?? [], at: now + lead, width: 512, height: 320, dusk: false, reduceMotion: true)
            let pixel = run.flatMap { engine.landing(lot: state.buildings[$0.target!].lot) } ?? (0, 0)
            let site = CGPoint(x: CGFloat(pixel.x * zoom), y: CGFloat((320 - pixel.y) * zoom))
            for n in 0..<Int((lead + travel + 2.2) * 30) {
                let seconds = Double(n) / 30 - lead
                var live = state
                live.advance(to: now + lead + max(0, seconds))
                let town = engine.frame(live, deliveries: run.map { [$0] } ?? [], at: now + lead + seconds, width: 512, height: 320, dusk: false, reduceMotion: false)
                guard let back = TownView.cgImage(town),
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
