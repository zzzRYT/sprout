import AppKit
import QuartzCore
import SproutTown

/// One thing on screen at one moment of a capture leaving for its building site. Points, y up.
struct SuckSprite: Equatable {
    enum Shape: Equatable {
        /// A part of the picture (unit rectangle from its top-left corner); `coarse` shows it as mosaic.
        case picture(CGRect, coarse: Bool)
        case ring, star
    }

    var shape: Shape
    var center: CGPoint
    var size: CGSize
    var rotation: CGFloat = 0
    var opacity: CGFloat = 1
}

/// How a capture travels from where it was to where its building goes. Each effect is a function of time
/// alone, so the overlay on screen and the offscreen recordings show the same motion.
enum SuckEffect: String, CaseIterable, Identifiable {
    case direct, genie, pixel, drop, vortex

    var id: String { rawValue }

    var title: String {
        switch self {
        case .direct: return say("직행 흡입")
        case .genie: return say("지니 깔때기")
        case .pixel: return say("픽셀 분해")
        case .drop: return say("뒤로 떨어져 깡충")
        case .vortex: return say("소용돌이")
        }
    }

    /// Seconds from the first movement until the picture is at the site.
    var duration: TimeInterval {
        switch self {
        case .direct: return 0.42
        case .genie: return 0.62
        case .pixel: return 0.90
        case .drop: return 0.68
        case .vortex: return 0.74
        }
    }

    /// The star that marks the arrival, after every effect.
    static let sparkle: TimeInterval = 0.24
    /// With Reduce Motion nothing travels: the picture fades where it is.
    static let fade: TimeInterval = 0.22
    static let whole = CGRect(x: 0, y: 0, width: 1, height: 1)

    /// Rows of mosaic squares for a picture of `size` cut into `columns`.
    static func rows(columns: Int, size: CGSize) -> Int {
        guard size.width > 0 else { return 1 }
        return min(columns * 2, max(1, Int((CGFloat(columns) * size.height / size.width).rounded())))
    }

    static func fading(at seconds: TimeInterval, from: CGRect) -> [SuckSprite] {
        [SuckSprite(shape: .picture(whole, coarse: false), center: CGPoint(x: from.midX, y: from.midY), size: from.size,
                    opacity: 1 - unit(CGFloat(seconds / fade)))]
    }

    /// Everything to draw `seconds` after the start: the picture leaves `from` and ends at `to`. The same
    /// sprites come back in the same order at every moment, hidden ones with no opacity.
    func sprites(at seconds: TimeInterval, from: CGRect, to: CGPoint, columns: Int = 16) -> [SuckSprite] {
        let t = Self.unit(CGFloat(seconds / duration)), start = CGPoint(x: from.midX, y: from.midY)
        let unit = Self.unit, mix = Self.mix, smooth = Self.smooth
        let late = CGFloat((seconds - duration) / Self.sparkle)
        let star = SuckSprite(shape: .star, center: to, size: CGSize(width: mix(10, 30, unit(late)), height: mix(10, 30, unit(late))),
                              rotation: unit(late) * 0.5, opacity: late < 0 || late > 1 ? 0 : 1 - late)
        func picture(_ centre: CGPoint, _ sx: CGFloat, _ sy: CGFloat, coarse: Bool, fadingFrom: CGFloat, rotation: CGFloat = 0) -> SuckSprite {
            SuckSprite(shape: .picture(Self.whole, coarse: coarse), center: centre, size: CGSize(width: from.width * sx, height: from.height * sy),
                       rotation: rotation, opacity: 1 - unit((t - fadingFrom) / (1 - fadingFrom)))
        }
        switch self {
        case .direct:
            // A short swell, then sideways first and down into the site, ever faster. Mosaic from 45%.
            func whole(_ t: CGFloat) -> SuckSprite {
                let u = unit((t - 0.12) / 0.88)
                let scale = t < 0.12 ? 1 + 0.04 * sin(.pi * t / 0.12) : mix(1, 0.04, pow(u, 1.1))
                return picture(Self.curve(start, CGPoint(x: to.x, y: start.y), to, pow(u, 2.4)), scale, scale, coarse: t >= 0.45, fadingFrom: 0.9)
            }
            let ghosts = [(0.10, 0.15), (0.05, 0.3)].map { lag, strength -> SuckSprite in
                var ghost = whole(max(0, t - lag))
                ghost.opacity = t < 1 ? ghost.opacity * strength : 0
                return ghost
            }
            return ghosts + [whole(t), star]
        case .genie:
            // Strips nearest the site narrow towards it first and pull the rest down the funnel.
            let count = 24, height = from.height / CGFloat(count)
            let ys = (0..<count).map { from.maxY - (CGFloat($0) + 0.5) * height }
            let distances = ys.map { abs($0 - to.y) }, near = distances.min()!, span = max(1, distances.max()! - near)
            return (0..<count).map { k in
                let local = unit((t - 0.35 * (distances[k] - near) / span) / 0.65)
                let squeeze = smooth(unit(local / 0.45)), fall = pow(unit((local - 0.15) / 0.85), 2)
                return SuckSprite(shape: .picture(CGRect(x: 0, y: CGFloat(k) / CGFloat(count), width: 1, height: 1 / CGFloat(count)), coarse: false),
                                  center: CGPoint(x: mix(start.x, to.x, squeeze), y: mix(ys[k], to.y, fall)),
                                  size: CGSize(width: from.width * mix(1, 0.05, squeeze), height: (height + 0.5) * mix(1, 0.2, fall)),
                                  opacity: 1 - unit((local - 0.9) / 0.1))
            } + [star]
        case .pixel:
            // The picture hardens into mosaic, then its squares leave one after another, nearest first.
            let rows = Self.rows(columns: columns, size: from.size)
            let w = from.width / CGFloat(columns), h = from.height / CGFloat(rows)
            let centres = (0..<rows * columns).map {
                CGPoint(x: from.minX + (CGFloat($0 % columns) + 0.5) * w, y: from.maxY - (CGFloat($0 / columns) + 0.5) * h)
            }
            let distances = centres.map { hypot($0.x - to.x, $0.y - to.y) }, near = distances.min()!, span = max(1, distances.max()! - near)
            return centres.indices.map { n in
                let local = unit((t - 0.24 - 0.46 * (distances[n] - near) / span) / 0.30), c = centres[n]
                let lift = CGPoint(x: (c.x + to.x) / 2, y: (c.y + to.y) / 2 + distances[n] * 0.25)
                return SuckSprite(shape: .picture(CGRect(x: CGFloat(n % columns) / CGFloat(columns), y: CGFloat(n / columns) / CGFloat(rows),
                                                         width: 1 / CGFloat(columns), height: 1 / CGFloat(rows)), coarse: t >= 0.17),
                                  center: Self.curve(c, lift, to, pow(local, 1.8)),
                                  size: CGSize(width: (w + 0.5) * mix(1, 0.35, local), height: (h + 0.5) * mix(1, 0.35, local)),
                                  opacity: local >= 1 ? 0 : 1)
            } + [star]
        case .drop:
            // It falls away into the background and lands beside the site, crouches, and hops onto it as a bundle.
            let ground = CGPoint(x: to.x + (start.x >= to.x ? 46 : -46), y: to.y)
            if t < 0.44 {
                let p = t / 0.44, scale = mix(1, 0.16, 1 - pow(1 - p, 2))
                return [picture(CGPoint(x: mix(start.x, ground.x, smooth(p)), y: mix(start.y, ground.y, smooth(p))), scale, scale, coarse: false, fadingFrom: 0.92), star]
            }
            let q = (t - 0.44) / 0.56
            if q < 0.25 {
                let crouch = sin(.pi * q / 0.25)
                return [picture(ground, 0.16 + 0.03 * crouch, 0.16 - 0.05 * crouch, coarse: true, fadingFrom: 0.92), star]
            }
            let v = (q - 0.25) / 0.75, scale = mix(0.16, 0.06, v)
            return [picture(CGPoint(x: mix(ground.x, to.x, v), y: mix(ground.y, to.y, v) + 34 * 4 * v * (1 - v)), scale, scale, coarse: true, fadingFrom: 0.92), star]
        case .vortex:
            // A third of a turn around the site while spinning in, under two closing rings.
            let reach = hypot(start.x - to.x, start.y - to.y), bearing = atan2(start.y - to.y, start.x - to.x)
            let u = pow(t, 1.6), angle = bearing + 2 * .pi * 0.35 * u, scale = mix(1, 0.03, pow(t, 0.9))
            let rings = [CGFloat(0), 0.5].map { phase -> SuckSprite in
                let beat = (t * 2 + phase).truncatingRemainder(dividingBy: 1), width = mix(110, 18, beat)
                return SuckSprite(shape: .ring, center: to, size: CGSize(width: width, height: width / 2), opacity: 0.8 * sin(.pi * beat) * sin(.pi * t))
            }
            return rings + [picture(CGPoint(x: to.x + reach * (1 - u) * cos(angle), y: to.y + reach * (1 - u) * sin(angle)), scale, scale,
                                    coarse: false, fadingFrom: 0.9, rotation: -2 * .pi * 1.25 * pow(t, 1.3)), star]
        }
    }

    private static func unit(_ u: CGFloat) -> CGFloat { min(1, max(0, u)) }
    private static func mix(_ a: CGFloat, _ b: CGFloat, _ u: CGFloat) -> CGFloat { a + (b - a) * u }
    private static func smooth(_ u: CGFloat) -> CGFloat { u * u * (3 - 2 * u) }
    /// Quadratic curve from `a` to `b`, bent towards `c`.
    private static func curve(_ a: CGPoint, _ c: CGPoint, _ b: CGPoint, _ u: CGFloat) -> CGPoint {
        let v = 1 - u
        return CGPoint(x: v * v * a.x + 2 * v * u * c.x + u * u * b.x, y: v * v * a.y + 2 * v * u * c.y + u * u * b.y)
    }

    static let gold = CGColor(srgbRed: 1, green: 0.84, blue: 0.46, alpha: 1)

    /// A four-pointed star filling `rect`.
    static func starPath(in rect: CGRect) -> CGPath {
        let path = CGMutablePath(), c = CGPoint(x: rect.midX, y: rect.midY)
        for i in 0..<8 {
            let radius = (i % 2 == 0 ? 0.5 : 0.14) * rect.width, angle = CGFloat(i) * .pi / 4
            let point = CGPoint(x: c.x + radius * cos(angle), y: c.y + radius * sin(angle))
            if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        path.closeSubpath()
        return path
    }

    /// Draws one moment into a bitmap: the recordings' side of the overlay's layers.
    static func draw(_ sprites: [SuckSprite], picture: CGImage, mosaic: CGImage, in ctx: CGContext) {
        for sprite in sprites where sprite.opacity > 0 && sprite.size.width > 0 && sprite.size.height > 0 {
            ctx.saveGState()
            ctx.translateBy(x: sprite.center.x, y: sprite.center.y)
            ctx.rotate(by: sprite.rotation)
            ctx.setAlpha(sprite.opacity)
            let box = CGRect(x: -sprite.size.width / 2, y: -sprite.size.height / 2, width: sprite.size.width, height: sprite.size.height)
            switch sprite.shape {
            case let .picture(part, coarse):
                ctx.interpolationQuality = coarse ? .none : .medium
                if let image = (coarse ? mosaic : picture).part(part) { ctx.draw(image, in: box) }
            case .ring:
                ctx.setStrokeColor(gold)
                ctx.setLineWidth(3)
                ctx.strokeEllipse(in: box)
            case .star:
                ctx.setFillColor(gold)
                ctx.addPath(starPath(in: box))
                ctx.fillPath()
            }
            ctx.restoreGState()
        }
    }
}

extension CGImage {
    /// A unit rectangle of the picture, from its top-left corner.
    func part(_ unit: CGRect) -> CGImage? {
        unit == SuckEffect.whole ? self : cropping(to: CGRect(x: unit.minX * CGFloat(width), y: unit.minY * CGFloat(height),
                                                               width: unit.width * CGFloat(width), height: unit.height * CGFloat(height)).integral)
    }

    /// The picture as `columns` flat squares across, one pixel each, in eight shades per channel like pixel art.
    func mosaic(columns: Int) -> CGImage? {
        let rows = SuckEffect.rows(columns: columns, size: CGSize(width: width, height: height))
        guard let ctx = CGContext(data: nil, width: columns, height: rows, bitsPerComponent: 8, bytesPerRow: columns * 4,
                                  space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
              let data = ctx.data else { return nil }
        ctx.interpolationQuality = .medium
        ctx.draw(self, in: CGRect(x: 0, y: 0, width: columns, height: rows))
        let bytes = data.bindMemory(to: UInt8.self, capacity: columns * rows * 4)
        for i in 0..<columns * rows * 4 where i % 4 != 3 { bytes[i] = bytes[i] / 32 * 32 + 16 }
        return ctx.makeImage()
    }
}

/// Plays an effect above everything on one display, in a window that takes no clicks and closes itself.
/// Core Animation runs it in the render server, so it stays smooth while the app is busy or in Low Power Mode.
@MainActor
enum SuckOverlay {
    private static var playing: [NSWindow] = []

    /// `from` and `to` are screen points. With `reduceMotion` the picture only fades where it is.
    static func play(_ picture: CGImage, from: CGRect, to: CGPoint, on screen: NSScreen, effect: SuckEffect, reduceMotion: Bool) {
        let origin = screen.frame.origin
        guard let stage = stage(picture, from: from.offsetBy(dx: -origin.x, dy: -origin.y), to: CGPoint(x: to.x - origin.x, y: to.y - origin.y),
                                effect: effect, reduceMotion: reduceMotion) else { return }
        let window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .statusBar
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.ignoresMouseEvents = true
        window.isReleasedWhenClosed = false
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle, .transient]
        let view = NSView(frame: CGRect(origin: .zero, size: screen.frame.size))
        view.layer = stage.layer
        view.wantsLayer = true
        window.contentView = view
        window.setFrame(screen.frame, display: false)
        window.orderFrontRegardless()
        playing.append(window)
        DispatchQueue.main.asyncAfter(deadline: .now() + stage.seconds + 0.1) {
            window.orderOut(nil)
            playing.removeAll { $0 === window }
        }
    }

    /// The effect as layers already animating, in the display's own points, and how long it runs.
    static func stage(_ picture: CGImage, from local: CGRect, to target: CGPoint, effect: SuckEffect, reduceMotion: Bool) -> (layer: CALayer, seconds: TimeInterval)? {
        // Fewer squares when the Mac is saving power.
        let columns = ProcessInfo.processInfo.isLowPowerModeEnabled ? 10 : 16
        let total = reduceMotion ? SuckEffect.fade : effect.duration + SuckEffect.sparkle
        let steps = Int((total * 60).rounded(.up))
        let moments = (0...steps).map { n -> [SuckSprite] in
            let seconds = Double(n) / 60
            return reduceMotion ? SuckEffect.fading(at: seconds, from: local) : effect.sprites(at: seconds, from: local, to: target, columns: columns)
        }
        guard let first = moments.first, let mosaic = picture.mosaic(columns: effect == .pixel ? columns : 40) else { return nil }
        let root = CALayer()

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for (index, sprite) in first.enumerated() {
            let track = moments.map { $0[index] }
            let layer: CALayer
            // Shapes are drawn once at this size and scaled; a picture starts at its own size.
            var size = CGSize(width: 100, height: 100)
            switch sprite.shape {
            case let .picture(part, _):
                layer = CALayer()
                layer.magnificationFilter = .nearest
                size = sprite.size
                let fine = picture.part(part), coarse = mosaic.part(part)
                let pictures = track.map { moment -> CGImage? in
                    if case .picture(_, coarse: true) = moment.shape { return coarse }
                    return fine
                }
                layer.contents = pictures.last ?? fine
                if pictures.contains(where: { $0 !== pictures[0] }) {
                    let swap = CAKeyframeAnimation(keyPath: "contents")
                    swap.values = pictures.map { $0 as Any }
                    swap.calculationMode = .discrete
                    add(swap, to: layer, lasting: total)
                }
            case .ring, .star:
                let shape = CAShapeLayer()
                let box = CGRect(origin: .zero, size: size)
                shape.path = sprite.shape == .ring ? CGPath(ellipseIn: box, transform: nil) : SuckEffect.starPath(in: box)
                shape.fillColor = sprite.shape == .ring ? nil : SuckEffect.gold
                shape.strokeColor = sprite.shape == .ring ? SuckEffect.gold : nil
                shape.lineWidth = 4
                layer = shape
            }
            guard size.width > 0, size.height > 0, let last = track.last else { continue }
            layer.bounds = CGRect(origin: .zero, size: size)
            func transform(_ s: SuckSprite) -> CATransform3D {
                CATransform3DScale(CATransform3DMakeRotation(s.rotation, 0, 0, 1), s.size.width / size.width, s.size.height / size.height, 1)
            }
            // The layer rests where the effect ends, so nothing flashes back when the animation is over.
            layer.position = last.center
            layer.transform = transform(last)
            layer.opacity = Float(last.opacity)
            let position = CAKeyframeAnimation(keyPath: "position")
            position.values = track.map { NSValue(point: $0.center) }
            let shape = CAKeyframeAnimation(keyPath: "transform")
            shape.values = track.map { NSValue(caTransform3D: transform($0)) }
            let opacity = CAKeyframeAnimation(keyPath: "opacity")
            opacity.values = track.map { $0.opacity }
            for animation in [position, shape, opacity] { add(animation, to: layer, lasting: total) }
            root.addSublayer(layer)
        }
        CATransaction.commit()
        return (root, total)
    }

    private static func add(_ animation: CAKeyframeAnimation, to layer: CALayer, lasting seconds: TimeInterval) {
        animation.duration = seconds
        layer.add(animation, forKey: animation.keyPath)
    }
}
