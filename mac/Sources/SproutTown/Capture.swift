import Foundation

/// What a capture decides about its building beyond (kind, size, seed): the generator's own wall and roof
/// materials, where the door sits along the front, and a detail for each other kind of content it showed.
public struct Look: Codable, Hashable {
    public let wall: String
    /// Upper floors and gables; nil in towns saved before 0.4 kept one wall colour.
    public let wall2: String?
    public let roof: String
    public let door: Double
    /// The runner-up contents of the capture, largest first. Each adds its own detail to the building.
    public let ornaments: [ContentCategory]?

    public let tag: CaptureTag?

    public init(wall: String, wall2: String? = nil, roof: String, door: Double, ornaments: [ContentCategory]? = nil, tag: CaptureTag? = nil) {
        self.wall = wall
        self.wall2 = wall2
        self.roof = roof
        self.door = door
        self.ornaments = ornaments
        self.tag = tag
    }
}

public struct RGB: Codable, Equatable, Sendable {
    public let r, g, b: Double

    public init(_ r: Double, _ g: Double, _ b: Double) {
        self.r = r
        self.g = g
        self.b = b
    }

    var saturation: Double {
        let high = max(r, g, b)
        return high == 0 ? 0 : (high - min(r, g, b)) / high
    }

    var luma: Double { 0.299 * r + 0.587 * g + 0.114 * b }

    /// Degrees, 0 = red.
    var hue: Double {
        let high = max(r, g, b), span = high - min(r, g, b)
        guard span > 0 else { return 0 }
        let h = high == r ? (g - b) / span : high == g ? 2 + (b - r) / span : 4 + (r - g) / span
        return (h * 60 + 360).truncatingRemainder(dividingBy: 360)
    }

    private var isNeutral: Bool { saturation < 0.18 }

    /// One of pixelgen's five plaster colours.
    public var wall: String {
        if isNeutral { return luma > 0.55 ? "cream" : "pale" }
        switch hue {
        case 20..<70: return "ochre"
        case 70..<170: return "sage"
        case 170..<300: return "pale"
        default: return "rose"
        }
    }

    /// One of pixelgen's four roof coverings.
    public var roof: String {
        if isNeutral { return "slate" }
        switch hue {
        case 20..<70: return "tile2"
        case 70..<170: return "moss"
        case 170..<300: return "slate"
        default: return "tile"
        }
    }
}

/// What a capture mostly shows. Only this reaches the town, never an app's name.
public enum ContentCategory: String, Codable, CaseIterable, Sendable {
    case code, document, table, chat, design, media, other

    /// What an app's windows usually show. A browser can show anything, so it is `other`.
    public init(bundleID: String?) {
        let id = bundleID?.lowercased() ?? ""
        self = Self.apps.first { $0.prefixes.contains { id.hasPrefix($0) } }?.category ?? .other
    }

    /// The building each kind of content orders, drawn with the art that kind already has.
    public var kind: BuildingKind {
        switch self {
        case .code: return .workshop
        case .document: return .bookstore
        case .table: return .warehouse
        case .chat: return .postOffice
        case .design: return .designOffice
        case .media: return .cinema
        case .other: return .cottage
        }
    }

    public var title: String {
        switch self {
        case .code: return "코딩"
        case .document: return "문서"
        case .table: return "표"
        case .chat: return "채팅"
        case .design: return "그림·디자인"
        case .media: return "사진·영상"
        case .other: return "기타"
        }
    }

    /// The rule-based category (macOS 13) and whether the evidence is good enough to count towards the town's identity.
    /// `shares` is how much of the capture each category's windows fill. A category filling 60% settles it,
    /// except `other` (browsers, unlisted apps), which says nothing about what was on screen: there, and where
    /// windows mix, the shape of the text decides. Without a telling shape the largest share stays, uncounted
    /// unless it filled 60%.
    public static func settle(shares: [ContentCategory: Double], shape: TextShape?) -> (category: ContentCategory, firm: Bool) {
        // Case order breaks ties so the same screen always gives the same answer.
        let top = allCases.filter { shares[$0, default: 0] > 0 }.max { shares[$0]! < shares[$1]! }
        let clear = top.map { shares[$0]! >= 0.6 } ?? false
        if let top, clear, top != .other { return (top, true) }
        switch shape {
        case .code: return (.code, true)
        case .prose: return (.document, true)
        case .table: return (.table, true)
        case .chat: return (.chat, true)
        case .visual: return (.media, true)
        default: return (top ?? .other, clear)
        }
    }

    // Bundle identifier prefixes, lowercased. The first match wins, so spreadsheets come before their suites.
    private static let apps: [(category: ContentCategory, prefixes: [String])] = [
        (.code, ["com.microsoft.vscode", "com.apple.dt.xcode", "com.jetbrains.", "com.googlecode.iterm2", "com.apple.terminal",
                 "dev.warp.", "com.mitchellh.ghostty", "dev.zed.", "com.sublimetext.", "com.todesktop.230313mzl4w4u92",
                 "net.kovidgoyal.kitty", "com.github.githubclient", "org.vim.macvim", "com.neovide.", "com.tinyapp.tableplus",
                 "com.postmanlabs.mac", "com.docker.docker", "com.google.android.studio", "org.alacritty", "com.apple.dt.instruments"]),
        (.table, ["com.apple.iwork.numbers", "com.microsoft.excel"]),
        (.design, ["com.figma.", "com.bohemiancoding.sketch", "com.adobe.", "com.pixelmatorteam.", "com.seriflabs.affinity",
                   "com.framer.", "org.blenderfoundation.blender", "com.canva.", "org.gimp.", "org.inkscape."]),
        (.chat, ["com.tinyspeck.slackmacgap", "com.kakao.kakaotalkmac", "com.hnc.discord", "com.apple.mobilesms",
                 "ru.keepcoder.telegram", "org.telegram.", "net.whatsapp.", "com.microsoft.teams", "us.zoom.xos",
                 "com.apple.mail", "com.microsoft.outlook", "jp.naver.line.mac", "com.readdle.smartemail", "com.apple.facetime"]),
        (.document, ["notion.id", "com.apple.iwork.", "com.microsoft.word", "com.microsoft.powerpoint",
                     "com.apple.notes", "md.obsidian", "com.apple.textedit", "com.apple.preview", "com.apple.ibooksx",
                     "com.linear", "com.apple.reminders", "com.apple.ical", "net.shinyfrog.bear", "com.lukilabs.lukiapp",
                     "com.hancom.", "com.microsoft.onenote"]),
        (.media, ["com.apple.music", "com.spotify.client", "com.apple.tv", "org.videolan.vlc", "com.colliderli.iina",
                  "com.apple.quicktimeplayerx", "com.apple.photos", "com.apple.finalcut", "com.apple.imovieapp", "com.apple.podcasts"]),
    ]
}

/// Everything the town learns from one capture. No pixels, window titles, text or app names.
public struct CaptureFeatures: Equatable, Sendable {
    /// Most common colour first, then the accent.
    public let colors: [RGB]
    /// Centre of the capture on its display, 0...1 from the top-left corner.
    public let x, y: Double
    /// Share of the display the capture covers, 0...1.
    public let area: Double
    /// How much of the capture each kind of content's windows fill. The desktop belongs to none.
    public let shares: [ContentCategory: Double]
    /// What the writing looked like; nil while it has not been read.
    public let shape: TextShape?
    public private(set) var category: ContentCategory
    public private(set) var firm: Bool
    public private(set) var tag: CaptureTag?
    private enum Source: Sendable { case rules, image, tagged }
    private var source = Source.rules
    var usesImageCategory: Bool { source != .rules }

    public init(colors: [RGB], x: Double, y: Double, area: Double, shares: [ContentCategory: Double], shape: TextShape? = nil) {
        self.colors = colors
        self.x = min(1, max(0, x))
        self.y = min(1, max(0, y))
        self.area = min(1, max(0, area))
        self.shares = shares
        self.shape = shape
        (category, firm) = ContentCategory.settle(shares: shares, shape: shape)
    }

    /// A nil image verdict is final. Neither the windows nor OCR may promote it.
    public func classified(as result: ContentCategory?) -> CaptureFeatures {
        var shot = self
        shot.source = .image
        shot.category = result ?? .other
        shot.firm = result != nil
        shot.tag = nil
        return shot
    }

    public func reading(_ lines: [TextLine], pixels: TextShape.Pixels) -> CaptureFeatures {
        guard awaitsText else { return self }
        if !usesImageCategory { return reading(TextShape.classify(lines, pixels: pixels)) }
        var shot = self
        shot.source = .tagged
        shot.tag = CaptureTag.recognize(lines.map(\.text).joined(separator: "\n"), in: category)
        return shot
    }

    /// The same rule-based capture once its text has been read.
    public func reading(_ shape: TextShape) -> CaptureFeatures {
        guard !usesImageCategory else { return self }
        return CaptureFeatures(colors: colors, x: x, y: y, area: area, shares: shares, shape: shape)
    }

    public var awaitsText: Bool {
        switch source {
        case .rules: return shape == nil && !countsForIdentity
        case .image: return firm && CaptureTag.supports(category)
        case .tagged: return false
        }
    }

    /// Whether this capture counts towards what the town is known for.
    public var countsForIdentity: Bool { category != .other && firm }

    public var tier: Tier { area < 0.10 ? .s : area < 0.45 ? .m : .l }

    /// What a capture orders.
    public struct Blueprint: Equatable {
        public let kind: BuildingKind
        public let tier: Tier
        public let look: Look
        /// 0...1, left to right: which cleared lot is rebuilt when there are several.
        public let position: Double
    }

    /// The one place that decides how a capture becomes a building.
    /// Kind: its category. Size: its share of the screen. Ground-floor wall: its main colour. Roof: its accent.
    /// Door and lot: its horizontal position. The other contents in it leave a mark by how much they fill:
    /// a runner-up filling 20% paints the upper floors in the accent and adds its detail, a third filling 10%
    /// adds its detail too.
    public static func blend(_ shot: CaptureFeatures) -> Blueprint {
        let main = shot.colors.first ?? RGB(1, 1, 1), accent = shot.colors.dropFirst().first ?? main
        let others = shot.usesImageCategory && !shot.firm ? [] : ContentCategory.allCases.filter { $0 != shot.category && $0 != .other && shot.shares[$0, default: 0] > 0 }
            .sorted { shot.shares[$0]! > shot.shares[$1]! }
        let second = others.first.flatMap { shot.shares[$0]! >= 0.2 ? $0 : nil }
        let third = others.dropFirst().first.flatMap { second != nil && shot.shares[$0]! >= 0.1 ? $0 : nil }
        let ornaments = [second, third].compactMap { $0 }
        return Blueprint(kind: shot.category.kind, tier: shot.tier,
                         look: Look(wall: main.wall, wall2: second == nil ? main.wall : accent.wall, roof: accent.roof,
                                    door: min(0.999, shot.x), ornaments: ornaments.isEmpty ? nil : ornaments,
                                    tag: shot.tag.flatMap { $0.routesToBuilding() ? $0 : nil }),
                         position: shot.x)
    }

    /// The most common colour and the strongest accent of a small RGBA8 thumbnail (4 bytes per pixel).
    public static func colors(rgba: [UInt8]) -> [RGB] {
        // 8 levels per channel: similar shades land in one bin, and its mean is the reported colour.
        var bins = [Int: (n: Int, r: Int, g: Int, b: Int)]()
        for i in stride(from: 0, to: rgba.count - 3, by: 4) {
            let (r, g, b) = (Int(rgba[i]), Int(rgba[i + 1]), Int(rgba[i + 2]))
            let key = r / 32 * 64 + g / 32 * 8 + b / 32
            let old = bins[key] ?? (0, 0, 0, 0)
            bins[key] = (old.n + 1, old.r + r, old.g + g, old.b + b)
        }
        // Keys break ties so the same picture always gives the same building.
        let ranked = bins.sorted { $0.value.n != $1.value.n ? $0.value.n > $1.value.n : $0.key < $1.key }.map { bin -> (n: Int, color: RGB) in
            let n = Double(bin.value.n) * 255
            return (bin.value.n, RGB(Double(bin.value.r) / n, Double(bin.value.g) / n, Double(bin.value.b) / n))
        }
        guard let main = ranked.first else { return [] }
        let total = rgba.count / 4
        // An accent covers at least 1% of the picture and would roof the building differently from the main
        // colour, so a darker shade of the background doesn't count. Without one the runner-up stands in.
        let accent = ranked.dropFirst().filter { $0.n * 100 >= total && $0.color.saturation >= 0.25 && $0.color.roof != main.color.roof }
            .max { Double($0.n) * $0.color.saturation < Double($1.n) * $1.color.saturation }
        return [main.color] + [accent ?? ranked.dropFirst().first].compactMap { $0?.color }
    }
}

public extension TownState {
    /// One capture orders one building at once. Its picture takes `seconds` of town time to reach the lot
    /// above the desktop; the materials are there when it arrives, and the work may begin.
    mutating func capture(_ shot: CaptureFeatures, at now: Date, arrivingAfter seconds: TimeInterval, timedBy engine: PixelEngine) -> Delivery {
        let index = buildings.count, count = 3
        var handoff = seconds
        take([shot], at: now) {
            handoff = engine.handoff($0, count: count)
            return seconds
        }
        // The engine's own run would hand over this long after its start.
        return Delivery(start: clock.addingTimeInterval(seconds - handoff), count: count, target: buildings.count > index ? index : nil, quiet: true)
    }

    /// Synthetic shots bring their own supplies, leaving the user's balance untouched.
    mutating func simulateCaptures(_ shots: [CaptureFeatures], at now: Date) {
        let balance = materials
        stock = shots.count
        capture(shots, at: now)
        stock = balance
    }

    mutating func capture(_ shots: [CaptureFeatures], at now: Date) {
        take(shots, at: now) { _ in 0 }
    }
}
