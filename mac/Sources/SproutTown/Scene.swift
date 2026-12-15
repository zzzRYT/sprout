import Foundation

/// Composes one frame of the town at logical resolution; the host scales it by an integer factor with
/// nearest-neighbour sampling (§5.4 rendering).
public final class SceneRenderer {
    private var sprites: [String: Sprite] = [:]
    private var background: (w: Int, h: Int, image: PixelImage)?

    public init() {}

    /// Largest integer scale that fits the 640×400 scene, and the logical canvas that covers the whole display.
    public static func fit(physicalWidth pw: Int, physicalHeight ph: Int) -> (scale: Int, width: Int, height: Int) {
        let scale = max(1, min(pw / Layout.width, ph / Layout.height))
        return (scale, (pw + scale - 1) / scale, (ph + scale - 1) / scale)
    }

    public func render(_ town: TownState, at now: Date, width: Int, height: Int, reduceMotion: Bool) -> PixelImage {
        let t = max(now, town.clock)
        let ox = (width - Layout.width) / 2, oy = (height - Layout.height) / 2
        var frame = backdrop(width: width, height: height, ox: ox, oy: oy)
        let placed = town.buildings.filter { $0.lot != nil }

        for row in Layout.rows.indices.reversed() {
            let spec = Layout.rows[row]
            for b in placed where b.lot!.row == row {
                let x = ox + spec.tileX(b.lot!.column), y = oy + spec.tileTop
                let sprite = self.sprite(b, spec)
                let stage = b.stage(at: t)
                if row == 0, stage == .done {
                    frame.fill(x + b.design.doorX, oy + spec.base, 8, 2, 0xFFEC_E4D4)
                }
                drawConstruction(&frame, sprite, stage: stage, progress: b.progress(at: t), start: b.start, now: t, x: x, y: y)
            }
        }

        for b in placed where b.start != nil && !b.done {
            let spec = Layout.rows[b.lot!.row]
            let x = ox + spec.tileX(b.lot!.column), y = oy + spec.tileTop
            let (gx, gw, gh) = spec.size == 64 ? (x + 12, 40, 4) : spec.size == 32 ? (x + 4, 24, 3) : (x, 16, 3)
            frame.fill(gx, y - 6, gw, gh, Palette.outline)
            frame.fill(gx + 1, y - 5, gw - 2, gh - 2, 0xFFF2_EEE6)
            frame.fill(gx + 1, y - 5, Rules.gaugeFill(b.progress(at: t), inner: gw - 2), gh - 2, 0xFF6C_C24A)
        }

        drawResidents(&frame, town, placed: placed, at: t, ox: ox, oy: oy, reduceMotion: reduceMotion)
        return frame
    }

    func sprite(_ b: Building, _ spec: RowSpec) -> Sprite {
        let id = "\(b.serial)-\(b.design.outlineIndex)-\(spec.size)-\(spec.tint)"
        if let s = sprites[id] { return s }
        let s = Sprite(design: b.design, size: spec.size, tint: spec.tint)
        sprites[id] = s
        return s
    }

    /// Stage pictures follow §5.3: stakes, scaffold, walls bottom-up, roof left-to-right, chimney/sign, done.
    func drawConstruction(_ frame: inout PixelImage, _ s: Sprite, stage: Stage, progress f: Double,
                          start: Date?, now: Date, x: Int, y: Int) {
        let n = s.size, k = 64 / n
        let ground = 60 / k
        if stage == .done { frame.blit(s.image, x: x, y: y); return }
        frame.fill(x + 8 / k, y + ground, 48 / k, max(1, 4 / k), 0xFFB8_9B72)  // reserved lot
        guard stage.rawValue >= Stage.stakes.rawValue else { return }

        var minX = n, maxX = 0, minY = n
        for py in 0..<n { for px in 0..<n where s.region(px, py) != .empty { minX = min(minX, px); maxX = max(maxX, px); minY = min(minY, py) } }
        let wood: UInt32 = 0xFF9C_6B3E
        let local = { (lo: Double, hi: Double) in min(1, max(0, (f - lo) / (hi - lo))) }

        if stage == .stakes {
            for sx in [minX, 12 / k, 51 / k, maxX] { frame.fill(x + sx, y + ground - max(2, 6 / k), 1, max(2, 6 / k), wood) }
            return
        }

        var keep: ((Int, Int) -> Bool)
        switch stage {
        case .scaffold: keep = { px, py in s.region(px, py) == .foundation }
        case .walls:
            let reveal = ground - Int(Double(ground - minY) * local(0.4, 0.65))
            keep = { px, py in
                let r = s.region(px, py)
                return r == .foundation || ((r == .body || r == .wing || r == .sign) && py >= reveal)
            }
        case .roof:
            let reveal = minX + Int(Double(maxX - minX + 1) * local(0.65, 0.85))
            keep = { px, py in
                let r = s.region(px, py)
                return r != .chimney && r != .sign && (r != .roof || px < reveal)
            }
        default:
            let reveal = ground - Int(Double(ground) * local(0.85, 1))
            keep = { px, py in
                let r = s.region(px, py)
                return (r != .chimney && r != .sign) || py >= reveal
            }
        }
        frame.blit(s.image, x: x, y: y, keep: keep)

        // Scaffold poles and ledgers; it grows during its stage and comes down in the second half of finishing.
        if stage == .finishing && f >= 0.925 { return }
        let top = stage == .scaffold ? ground - Int(Double(ground - minY) * local(0.2, 0.4)) : minY
        var px = minX
        while px <= maxX { frame.fill(x + px, y + top, 1, ground - top, wood); px += max(2, 12 / k) }
        frame.fill(x + maxX, y + top, 1, ground - top, wood)
        var py = ground - max(2, 8 / k)
        while py >= top { frame.fill(x + minX, y + py, maxX - minX + 1, 1, wood); py -= max(2, 8 / k) }
    }

    static let shirts: [UInt32] = [0xFFD9_534F, 0xFF4F_86C6, 0xFFE2_B33C, 0xFF5C_A35C, 0xFF9B_6CC0, 0xFFE0_7B39]

    func drawResidents(_ frame: inout PixelImage, _ town: TownState, placed: [Building], at t: Date,
                       ox: Int, oy: Int, reduceMotion: Bool) {
        let clock = t.timeIntervalSinceReferenceDate
        var working: [Int: (x: Int, y: Int, size: Int, hammer: Bool)] = [:]
        for b in placed where b.start != nil && !b.done {
            guard let w = b.worker else { continue }
            let spec = Layout.rows[b.lot!.row]
            let site = (x: spec.tileX(b.lot!.column) + max(2, spec.size / 10), y: spec.base + (spec.size == 64 ? 4 : 1))
            let walk = reduceMotion ? 1 : min(1, t.timeIntervalSince(b.start!) / 6)
            working[w] = (Layout.plaza.x + Int(Double(site.x - Layout.plaza.x) * walk),
                          Layout.plaza.y + Int(Double(site.y - Layout.plaza.y) * walk),
                          walk < 1 ? 64 : spec.size, walk >= 1 && !reduceMotion && Int(clock * 4) % 2 == 0)
        }
        for i in 0..<town.population {
            let shirt = Self.shirts[i % Self.shirts.count]
            if let w = working[i] {
                person(&frame, x: ox + w.x, y: oy + w.y, size: w.size, shirt: shirt, hammer: w.hammer, step: false)
            } else {
                let side = i % 2 == 0 ? -1 : 1
                let sway = reduceMotion ? 0 : Int((sin(clock * 0.7 + Double(i)) * 6).rounded())
                person(&frame, x: ox + Layout.plaza.x + side * (8 + 9 * (i / 2)) + sway, y: oy + Layout.plaza.y + 2,
                       size: 64, shirt: shirt, hammer: false, step: !reduceMotion && Int(clock * 3 + Double(i)) % 2 == 0)
            }
        }
    }

    /// Feet at (x, y). Native sprites per depth: 4×8 front, 2×4 middle, 1×3 far.
    func person(_ frame: inout PixelImage, x: Int, y: Int, size: Int, shirt: UInt32, hammer: Bool, step: Bool) {
        let hair: UInt32 = 0xFF4A_3426, skin: UInt32 = 0xFFF0_C8A0, pants: UInt32 = 0xFF3E_4A63
        switch size {
        case 64:
            frame.fill(x + 1, y - 8, 2, 1, hair)
            frame.fill(x + 1, y - 7, 2, 1, skin)
            frame.fill(x, y - 6, 4, 3, shirt)
            frame[x, y - 4] = skin
            frame[x + 3, y - 4] = skin
            frame.fill(x + 1, y - 3, 2, 2, pants)
            frame[step ? x : x + 1, y - 1] = Palette.outline
            frame[step ? x + 3 : x + 2, y - 1] = Palette.outline
            if hammer {
                frame.fill(x + 4, y - 7, 2, 2, Palette.outline)
                frame[x + 4, y - 5] = 0xFF9C_6B3E
            }
        case 32:
            frame.fill(x, y - 4, 2, 1, skin)
            frame.fill(x, y - 3, 2, 2, shirt)
            frame.fill(x, y - 1, 2, 1, pants)
        default:
            frame[x, y - 3] = skin
            frame[x, y - 2] = shirt
            frame[x, y - 1] = pants
        }
    }

    /// Fixed sky, mountains, hills, street and plaza. Rows outside the 640×400 scene extend the edge bands.
    func backdrop(width: Int, height: Int, ox: Int, oy: Int) -> PixelImage {
        if let bg = background, bg.w == width, bg.h == height { return bg.image }
        var img = PixelImage(width: width, height: height)
        func tri(_ v: Double) -> Double { abs(v - v.rounded(.down) - 0.5) * 2 }
        for cy in 0..<height {
            let y = cy - oy
            for cx in 0..<width {
                let x = Double(cx - ox)
                let peak = 158 - Int(28 * tri(x / 151) + 14 * tri(x / 53 + 0.3))
                let hill = 206 - Int(8 * tri(x / 97 + 0.6))
                let mid = 248 - Int(6 * tri(x / 71 + 0.2))
                let c: UInt32
                switch y {
                case ..<56: c = 0xFF8F_C1E3
                case ..<112: c = 0xFFA9_D2EC
                case _ where y < peak: c = 0xFFC4_E2F2
                case _ where y < hill: c = y < peak + 4 ? 0xFFDD_E7EE : 0xFFA3_B8CC
                case _ where y < mid: c = 0xFFA6_C6A0
                case ..<300: c = 0xFF94_BE8C
                case ..<372: c = 0xFF86_B86F
                case ..<380: c = (cx - ox) % 8 == 0 || y == 379 ? 0xFFC4_BAA8 : 0xFFD8_CFC0
                case 380: c = 0xFFA9_A296
                case ..<400: c = y == 390 && (cx - ox) % 16 < 8 ? 0xFFE8_E2D0 : 0xFF6E_6E73
                case 400: c = 0xFFA9_A296
                default: c = 0xFF86_B86F
                }
                img.pixels[cy * width + cx] = c
            }
        }
        // Plaza: paved square with a small fountain (front row centre cell).
        let px = ox + 284 + 4, py = oy + 336
        img.fill(px, py, 64, 36, 0xFFE3_D9C6)
        img.fill(px + 20, py + 18, 24, 12, Palette.outline)
        img.fill(px + 21, py + 19, 22, 10, 0xFFB7_B2A8)
        img.fill(px + 23, py + 21, 18, 6, Palette.glass[1])
        img.fill(px + 31, py + 10, 2, 11, Palette.glass[0])
        img.fill(px + 29, py + 9, 6, 2, Palette.glass[0])
        background = (width, height, img)
        return img
    }
}
