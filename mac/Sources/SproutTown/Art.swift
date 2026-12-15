import Foundation

// Placeholder art: the final medieval, 3D-looking, packed-village look comes from a separate art task.
// Drawing lives only here and in Scene.swift (SceneRenderer); rules and layout never depend on it.

/// Opaque-or-clear ARGB pixels (0xAARRGGBB, 0 = transparent), origin top-left.
public struct PixelImage {
    public let width: Int
    public let height: Int
    public var pixels: [UInt32]

    public init(width: Int, height: Int, fill: UInt32 = 0) {
        self.width = width
        self.height = height
        pixels = [UInt32](repeating: fill, count: width * height)
    }

    public subscript(x: Int, y: Int) -> UInt32 {
        get { x >= 0 && y >= 0 && x < width && y < height ? pixels[y * width + x] : 0 }
        set { if x >= 0 && y >= 0 && x < width && y < height { pixels[y * width + x] = newValue } }
    }

    public mutating func fill(_ x: Int, _ y: Int, _ w: Int, _ h: Int, _ color: UInt32) {
        for yy in max(0, y)..<min(height, y + h) where w > 0 {
            for xx in max(0, x)..<min(width, x + w) { pixels[yy * width + xx] = color }
        }
    }

    /// Copies the opaque pixels of `src` for which `keep(x, y)` holds.
    public mutating func blit(_ src: PixelImage, x: Int, y: Int, keep: ((Int, Int) -> Bool)? = nil) {
        for sy in 0..<src.height {
            let ty = y + sy
            guard ty >= 0, ty < height else { continue }
            for sx in 0..<src.width {
                let c = src.pixels[sy * src.width + sx]
                let tx = x + sx
                if c != 0, tx >= 0, tx < width, keep?(sx, sy) ?? true { pixels[ty * width + tx] = c }
            }
        }
    }
}

public enum Palette {
    public static let outline: UInt32 = 0xFF34_3741
    public static let foundation: UInt32 = 0xFF65_6D70
    public static let door: UInt32 = 0xFF6B_4A30
    public static let doorLight: UInt32 = 0xFF8E_6542
    public static let glass: [UInt32] = [0xFFCF_E3DB, 0xFF78_AFAE, 0xFF52_7F89]
    public static let lit: UInt32 = 0xFFF7_D774
    public static let haze: UInt32 = 0xFFA8_C0D8

    /// wall, roof, accent: light / mid / dark each.
    static func colors(_ kind: BuildingKind) -> (wall: [UInt32], roof: [UInt32], accent: [UInt32]) {
        switch kind {
        case .cottage: return ([0xFFE8C79A, 0xFFC99A63, 0xFF8E6542], [0xFFD9826B, 0xFFB45A4A, 0xFF7E3B3A], [0xFFC8735A, 0xFF9E4F3F, 0xFF6E3530])
        case .workshop: return ([0xFFC9D1D6, 0xFF9AA6AE, 0xFF6B7880], [0xFF7F8C96, 0xFF5E6B75, 0xFF434E57], [0xFFF2C14E, 0xFFD4972B, 0xFF9C6A1C])
        case .warehouse: return ([0xFFD9B48A, 0xFFB88B5E, 0xFF86603D], [0xFF8FA37A, 0xFF6E8459, 0xFF4F6340], [0xFFF0DDB8, 0xFFC9A26B, 0xFF6B522E])
        case .designOffice: return ([0xFFE6EEF2, 0xFFB8C8D2, 0xFF8396A3], [0xFF5D7A99, 0xFF45607D, 0xFF32475E], [0xFFDCEBF7, 0xFF4F86B8, 0xFF315F8A])
        case .cinema: return ([0xFFD97A6C, 0xFFB25A50, 0xFF7D3D3A], [0xFF4A4560, 0xFF36324A, 0xFF252234], [0xFFF4D35E, 0xFFD9A931, 0xFF3A2E1C])
        case .recordShop: return ([0xFFB9A3D0, 0xFF9580B0, 0xFF6C5A86], [0xFF5B4A72, 0xFF45385A, 0xFF2F2640], [0xFFF6D5E2, 0xFFD27A9A, 0xFF5A2440])
        case .bookstore: return ([0xFFEFE6D2, 0xFFD8C9AA, 0xFFAE9A78], [0xFF6E8B5E, 0xFF556F48, 0xFF3D5234], [0xFFEDC3A4, 0xFFD78D7C, 0xFFA45D5B])
        case .postOffice: return ([0xFFF0D9A8, 0xFFD9B676, 0xFFA88848], [0xFFC0504D, 0xFF96393A, 0xFF6A2729], [0xFFF5F0E6, 0xFF4F7CC0, 0xFF244574])
        case .photoStudio: return ([0xFFCFE3DB, 0xFF78AFAE, 0xFF527F89], [0xFF4E6E7E, 0xFF3B5664, 0xFF2A3F4A], [0xFFF2F2EA, 0xFFC8C8BC, 0xFF2E3440])
        case .generalStore: return ([0xFFB8B0A0, 0xFF958D7E, 0xFF6E675B], [0xFF7A9A6A, 0xFF5E7D50, 0xFF435A3A], [0xFFF2EDE3, 0xFFD95F5F, 0xFFA84040])
        case .garage: return ([0xFFA7B0B5, 0xFF7F8A90, 0xFF5A646A], [0xFF4C5A63, 0xFF38444C, 0xFF262F35], [0xFFF3D3B0, 0xFFE08A3C, 0xFF84491B])
        }
    }

    /// Integer blend toward haze: depth rows get paler and bluer, one flat step per row (no gradients).
    public static func tint(_ c: UInt32, _ amount: Int) -> UInt32 {
        guard amount > 0, c != 0 else { return c }
        func ch(_ v: UInt32, _ s: UInt32) -> UInt32 { (v >> s & 0xFF) * UInt32(100 - amount) / 100 + (haze >> s & 0xFF) * UInt32(amount) / 100 }
        return 0xFF00_0000 | ch(c, 16) << 16 | ch(c, 8) << 8 | ch(c, 0)
    }
}

/// Shop symbol on the 14×6 inner sign board: '#' accent dark, '+' accent mid.
let glyphs: [BuildingKind: [String]] = [
    .photoStudio: ["....######....", "...#..++..#...", "...#.++++.#...", "...#..++..#...", "....######....", ".............."],
    .bookstore: [".#####..#####.", ".#.++.##.++.#.", ".#....##....#.", ".#.++.##.++.#.", ".#####..#####.", ".............."],
    .warehouse: ["....######....", "....#.##.#....", "....######....", "....#++++#....", "....######....", ".............."],
    .workshop: [".....#..#.....", "....######....", "...##.++.##...", "....######....", ".....#..#.....", ".............."],
    .designOffice: ["..##########..", "..#.#.#.#.##..", "..#.+++++.##..", "..##########..", "..............", ".............."],
    .cinema: ["##############", "#.#.#.#.#.#.##", "#++++#++++#++#", "#.#.#.#.#.#.##", "##############", ".............."],
    .recordShop: ["....######....", "...#++++++#...", "...#++##++#...", "...#++++++#...", "....######....", ".............."],
    .postOffice: ["..##########..", "..##......##..", "..#.##..##.#..", "..#...##...#..", "..##########..", ".............."],
    .generalStore: ["#+#+#+#+#+#+#+", "#+#+#+#+#+#+#+", "..............", "..####..####..", "..#++#..#++#..", ".............."],
    .garage: ["..##......##..", "...##....##...", "....##++##....", "...##....##...", "..##......##..", ".............."],
]

/// A building drawn natively at one depth size (64 front, 32 middle, 16 far), plus the region of every pixel
/// so construction stages can reveal it part by part.
public struct Sprite {
    public let image: PixelImage
    public let regions: [Region]
    public let size: Int

    public func region(_ x: Int, _ y: Int) -> Region { regions[y * size + x] }

    /// Depth sizes share the 4px-anchored grammar: every edge sits on a multiple of 4, so sampling the
    /// structure on the size's own grid is exact. Details (pattern, sign glyph) are drawn per size, not scaled.
    public init(design: Design, size: Int, tint: Int = 0) {
        let k = 64 / size
        let outline = design.outline
        let (wall, roof, accent) = Palette.colors(design.kind)
        let t = outline.top
        var img = PixelImage(width: size, height: size)
        var regions = [Region](repeating: .empty, count: size * size)

        for py in 0..<size {
            for px in 0..<size {
                let x = px * k, y = py * k
                let r = outline.region(x: x, y: y)
                regions[py * size + px] = r
                let c: UInt32
                switch r {
                case .empty, .sign: continue
                case .foundation: c = Palette.foundation
                case .body, .wing:
                    let shade = r == .wing ? 1 : 0
                    let pattern: Bool
                    switch k == 1 ? design.wallStyle : -1 {
                    case 0: pattern = y % 4 == 3
                    case 1: pattern = x % 4 == 0
                    case 2: pattern = y % 6 == 5 || (x + (y / 6 % 2) * 4) % 8 == 0
                    case 3: pattern = x % 8 == 0 || y % 8 == 0
                    default: pattern = false
                    }
                    c = wall[min(2, shade + (pattern ? 1 : 0))]
                case .roof:
                    let cell = (x - 8) / 4
                    let capTop = t - outline.roof[cell]
                    if py == (t / k) - 1 { c = roof[2] }
                    else if y == capTop { c = roof[0] }
                    else if k == 1, design.roofStyle == 0, x % 4 == 1, y % 4 == 2 { c = roof[2] }
                    else if k == 1, design.roofStyle == 1, x % 4 == 3 { c = roof[2] }
                    else if k == 1, design.roofStyle == 2, outline.roof[cell] == 8, x % 4 != 0, (capTop + 2...capTop + 4).contains(y) { c = Palette.glass[0] }
                    else { c = roof[1] }
                case .chimney:
                    c = y < 12 ? accent[2] : (k == 1 && y % 4 == 0 ? accent[2] : accent[1])
                }
                img[px, py] = c
            }
        }

        func rect(_ x: Int, _ y: Int, _ w: Int, _ h: Int, _ c: UInt32) { img.fill(x / k, y / k, max(1, w / k), max(1, h / k), c) }

        // Door: 8×16 at y=44 (§4 ④).
        rect(design.doorX, 44, 8, 16, Palette.door)
        if k == 1 {
            img.fill(design.doorX, 44, 1, 16, Palette.outline)
            img.fill(design.doorX + 7, 44, 1, 16, Palette.outline)
            img.fill(design.doorX, 44, 8, 1, Palette.outline)
            switch design.doorStyle {
            case 0: img[design.doorX, 44] = wall[0]; img[design.doorX + 7, 44] = wall[0]; img[design.doorX + 1, 45] = Palette.outline; img[design.doorX + 6, 45] = Palette.outline
            case 1: img[design.doorX + 5, 52] = accent[0]
            default: img.fill(design.doorX + 4, 45, 1, 15, Palette.doorLight)
            }
        }

        // Windows: the two free door columns at y=48, upper pair at T+4, extra pair at T+20 for L.
        var windows = [16, 28, 40].filter { $0 != design.doorX }.map { ($0, 48) } + [(16, t + 4), (40, t + 4)]
        if design.tier == .l && design.kind != .cottage { windows += [(16, t + 20), (40, t + 20)] }
        if design.kind == .cottage { windows.append((28, t + 4)) }
        for (wx, wy) in windows {
            if k == 4 {
                img[wx / 4 + 1, wy / 4 + 1] = Palette.lit
                continue
            }
            rect(wx, wy, 8, 8, Palette.outline)
            rect(wx + k, wy + k, 8 - 2 * k, 8 - 2 * k, Palette.glass[1])
            img[(wx + k) / k, (wy + k) / k] = Palette.glass[0]
            if k == 1 {
                switch design.windowStyle {
                case 0: for (cx, cy) in [(0, 0), (7, 0), (0, 7), (7, 7)] { img[wx + cx, wy + cy] = wall[0] }
                case 1: img.fill(wx + 1, wy + 4, 6, 1, Palette.outline); img.fill(wx + 4, wy + 1, 1, 6, Palette.outline)
                default: img.fill(wx + 1, wy + 6, 6, 1, Palette.glass[2]); img[wx + 2, wy + 2] = Palette.glass[0]
                }
            }
        }

        // Sign board 16×8 at (24, T+4) for shops (§4 ⑤); far rows drop it.
        if design.kind != .cottage, k < 4 {
            rect(24, t + 4, 16, 8, Palette.outline)
            rect(24 + k, t + 4 + k, 16 - 2 * k, 8 - 2 * k, k == 1 ? accent[0] : accent[1])
            for yy in t + 4..<t + 12 { for xx in 24..<40 where yy % k == 0 && xx % k == 0 { regions[yy / k * size + xx / k] = .sign } }
            if k == 1, let glyph = glyphs[design.kind] {
                for (gy, row) in glyph.enumerated() {
                    for (gx, ch) in row.enumerated() where ch != "." {
                        img[25 + gx, t + 5 + gy] = ch == "#" ? accent[2] : accent[1]
                    }
                }
            }
        }

        // 1px outline on the mask edge.
        let opaque = img.pixels.map { $0 != 0 }
        for py in 0..<size {
            for px in 0..<size where opaque[py * size + px] {
                let edge = [(-1, 0), (1, 0), (0, -1), (0, 1)].contains { dx, dy in
                    let nx = px + dx, ny = py + dy
                    return nx < 0 || ny < 0 || nx >= size || ny >= size || !opaque[ny * size + nx]
                }
                if edge { img[px, py] = Palette.outline }
            }
        }

        if tint > 0 {
            img.pixels = img.pixels.map { $0 == Palette.lit ? $0 : Palette.tint($0, tint) }
        }
        image = img
        self.regions = regions
        self.size = size
    }
}
