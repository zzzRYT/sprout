import Foundation

/// How the town is drawn. It is never saved with the town, so every choice here can be taken back at any time.
public struct Scenery: Equatable {
    public enum Art: String, CaseIterable {
        /// Houses of many forms, all drawn at one pixel size (JS/house.js).
        case village
        /// The houses as they were drawn before house.js.
        case classic

        public var displayName: String { self == .village ? "새 그림" : "이전 그림" }
    }

    public enum Season: String, CaseIterable {
        case calendar, spring, summer, autumn, winter
        /// The town as it was before it had seasons: no weather either.
        case off

        public var displayName: String {
            switch self {
            case .calendar: "날짜 따라"
            case .spring: "봄"
            case .summer: "여름"
            case .autumn: "가을"
            case .winter: "겨울"
            case .off: "계절 없음"
            }
        }
    }

    public enum Weather: String, CaseIterable {
        case auto, clear, rain, snow

        public var displayName: String {
            switch self {
            case .auto: "자동"
            case .clear: "맑음"
            case .rain: "비"
            case .snow: "눈"
            }
        }
    }

    public var art: Art
    public var season: Season
    public var weather: Weather

    public init(art: Art = .village, season: Season = .calendar, weather: Weather = .auto) {
        self.art = art
        self.season = season
        self.weather = weather
    }

    /// The sky over `town` at a moment on the wall clock; nil draws the town without seasons.
    public func climate(at wall: Date, over town: TownState, calendar: Calendar = .current) -> Climate? {
        season == .off ? nil : Climate(self, at: wall, seed: town.key.prefix(8).reduce(0) { $0 << 8 | UInt64($1) }, calendar: calendar)
    }
}

/// Season and weather of one moment, everything but the names 0…1. Nothing is looked up or saved: the date gives the
/// season (northern hemisphere) and the town's key the weather, so one town at one moment always has the same sky.
public struct Climate: Equatable {
    public enum Season: String { case spring, summer, autumn, winter }

    public internal(set) var from: Season, to: Season
    /// How far `from` has turned into `to`; the turn takes the week before and the week after the month begins.
    public internal(set) var mix = 0.0
    public internal(set) var rain = 0.0, snow = 0.0
    /// Snow lying on roofs and ground, and water standing on the lanes.
    public internal(set) var cover = 0.0, wet = 0.0

    private static let turn = 7 * 86400.0

    init(_ scenery: Scenery, at date: Date, seed: UInt64, calendar: Calendar) {
        if let fixed = Season(rawValue: scenery.season.rawValue) {
            (from, to) = (fixed, fixed)
        } else {
            let season = { (month: Int) -> Season in [.winter, .spring, .summer, .autumn][month % 12 / 3] }
            let month = calendar.dateInterval(of: .month, for: date)!, m = calendar.component(.month, from: date)
            from = season(m)
            to = from
            if m % 3 == 0, date < month.start + Self.turn {
                from = season(m - 1)
                mix = 0.5 + date.timeIntervalSince(month.start) / Self.turn / 2
            } else if m % 3 == 2, date > month.end - Self.turn {
                to = season(m + 1)
                mix = 0.5 - month.end.timeIntervalSince(date) / Self.turn / 2
            }
        }
        let cold: Double = from == to ? (from == .winter ? 1 : 0) : from == .winter ? 1 - mix : to == .winter ? mix : 0
        // A share of the hours of each season is wet: a dry autumn, summer showers, a snowy winter.
        let gate = { (s: Season) -> Double in [.spring: 0.65, .summer: 0.6, .autumn: 0.66, .winter: 0.59][s]! }
        let threshold = gate(from) * (1 - mix) + gate(to) * mix, share = Self.smooth((cold - 0.3) / 0.4)
        let now = date.timeIntervalSince1970 / 3600
        let falling = { (hour: Double) -> Double in Self.smooth((Self.noise(hour / 9, seed) * 0.72 + Self.noise(hour / 2.6, ~seed) * 0.28 - threshold) / 0.2) }
        // What fell over the last hours, fading as it melts or dries.
        let fallen = { (hours: Double, step: Double, fade: Double) -> Double in
            stride(from: step / 2, to: hours, by: step).reduce(0.0) { (sum: Double, ago: Double) -> Double in
                sum + falling(now - ago) * exp(-ago / fade)
            }
        }
        let ground = 0.4 * Self.smooth(cold)
        switch scenery.weather {
        case .clear: cover = ground
        case .rain: (rain, wet, cover) = (0.8, 1, ground / 2)
        case .snow: (snow, cover) = (0.7, 0.8)
        case .auto:
            rain = falling(now) * (1 - share)
            snow = falling(now) * share
            // What fell lately is still lying: snow for days, puddles for an afternoon.
            cover = min(0.9, ground + fallen(72, 1, 30) * 0.055) * Self.smooth(cold * 1.6)
            wet = min(1, fallen(10, 0.5, 2.5) * 0.32) * (1 - share)
            // The thaw leaves puddles of its own.
            if from == .winter, to == .spring { wet = max(wet, 2 * mix * (1 - mix)) }
        }
    }

    private static func smooth(_ x: Double) -> Double {
        let t = min(1, max(0, x))
        return t * t * (3 - 2 * t)
    }

    /// Smooth value noise along a line, 0…1.
    private static func noise(_ x: Double, _ seed: UInt64) -> Double {
        func value(_ i: Double) -> Double {
            var h = UInt64(bitPattern: Int64(i)) &* 0x9E37_79B9_7F4A_7C15 ^ seed
            h = (h ^ h >> 30) &* 0xBF58_476D_1CE4_E5B9
            h = (h ^ h >> 27) &* 0x94D0_49BB_1331_11EB
            return Double((h ^ h >> 31) >> 11) / Double(1 << 53)
        }
        let i = x.rounded(.down), u = smooth(x - i)
        return value(i) * (1 - u) + value(i + 1) * u
    }

    var input: [String: Any] {
        ["from": from.rawValue, "to": to.rawValue, "mix": mix, "rain": rain, "snow": snow, "cover": cover, "wet": wet]
    }
}
