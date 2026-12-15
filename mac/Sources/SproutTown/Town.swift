import Foundation

/// World coordinate of a building: depth row (0 = front street) and signed column around the centre.
/// Kept as (horizontal position, depth row) so a later 3D map can reuse it (appendix).
public struct Lot: Codable, Hashable {
    public let row: Int
    public let column: Int
}

public struct RowSpec {
    public let base: Int      // sidewalk line the foundation sits on
    public let size: Int      // native sprite size: 64 / 32 / 16
    public let pitch: Int
    public let plaza: Int     // centre gap reserved for the plaza
    public let stagger: Int
    public let tint: Int      // % toward haze (aerial perspective)

    public var tileTop: Int { base - 60 * size / 64 }

    public func tileX(_ column: Int) -> Int {
        let cell = column >= 0 ? 320 + plaza / 2 + stagger + column * pitch : 320 - plaza / 2 + stagger + column * pitch
        return cell + (pitch - size) / 2
    }
}

public enum Layout {
    public static let width = 640
    public static let height = 400
    public static let plaza = (x: 320, y: 376)

    static let near: [RowSpec] = [
        RowSpec(base: 372, size: 64, pitch: 72, plaza: 72, stagger: 0, tint: 0),
        RowSpec(base: 296, size: 32, pitch: 36, plaza: 0, stagger: 0, tint: 18),
        RowSpec(base: 252, size: 32, pitch: 36, plaza: 0, stagger: 18, tint: 28),
    ]

    /// Town grows backward without end: front street (64px), two hill rows (32px), then a far row (16px)
    /// every 14px up the horizon. A row's spec is fixed by its number, so existing lots never move.
    // shortcut: far rows past the top of the canvas (about 560 buildings in) are built but drawn off-screen;
    // give the scene a camera when the art task defines how a big town is framed.
    public static func row(_ r: Int) -> RowSpec {
        if r < near.count { return near[r] }
        let far = r - near.count
        return RowSpec(base: 210 - 14 * far, size: 16, pitch: 18, plaza: 0, stagger: far % 2 * 9, tint: min(76, 40 + 6 * far))
    }

    /// Fill order within a row: first lot left of the plaza then right, outward (§5.4, appendix).
    public static func lots(row r: Int) -> [Lot] {
        let spec = row(r)
        let fits = { (c: Int) -> Bool in
            let x = spec.tileX(c) - (spec.pitch - spec.size) / 2
            return x >= 0 && x + spec.pitch <= width
        }
        var out: [Lot] = []
        for i in 0... {
            let pair = [-(i + 1), i].filter(fits)
            if pair.isEmpty { break }
            out += pair.map { Lot(row: r, column: $0) }
        }
        return out
    }
}

public enum Stage: Int, Codable {
    case reserved, walking, stakes, scaffold, walls, roof, finishing, done

    public var label: String {
        ["대기", "이동", "말뚝", "비계", "벽 공사", "지붕 공사", "마감", "준공"][rawValue]
    }
}

public struct Building: Codable, Identifiable {
    public let serial: Int
    public let design: Design
    public let lot: Lot
    public let ordered: Date
    public internal(set) var start: Date?
    public internal(set) var end: Date?
    public internal(set) var worker: Int?
    public internal(set) var done = false

    public var id: Int { serial }
    public var duration: TimeInterval { Rules.duration(design.kind, design.tier) }

    public func progress(at t: Date) -> Double {
        guard let start else { return 0 }
        return min(1, max(0, t.timeIntervalSince(start) / duration))
    }

    public func stage(at t: Date) -> Stage {
        if done { return .done }
        guard let start else { return .reserved }
        return Rules.stage(elapsed: t.timeIntervalSince(start), duration: duration)
    }
}

public enum Rules {
    public static let perJob = 30
    public static let perDay = 60

    /// Concurrent construction slots S = 1 + ⌊(P−1)/4⌋ (§5.1).
    public static func slots(population: Int) -> Int { 1 + (population - 1) / 4 }

    /// Migration happens at B = 6, 12, 18, 24, then every 48 (§5.1).
    public static func arrivals(built b: Int) -> Int {
        let arrives = [6, 12, 18, 24].contains(b) || (b > 24 && (b - 24) % 48 == 0)
        return arrives ? 1 + b / 192 : 0
    }

    public static func duration(_ kind: BuildingKind, _ tier: Tier) -> TimeInterval {
        kind == .cottage ? 60 : [180, 240, 300][tier.rawValue]
    }

    public static func stage(elapsed: TimeInterval, duration d: TimeInterval) -> Stage {
        let f = elapsed / d
        if elapsed < 6 { return .walking }
        if f < 0.2 { return .stakes }
        if f < 0.4 { return .scaffold }
        if f < 0.65 { return .walls }
        if f < 0.85 { return .roof }
        if f < 1 { return .finishing }
        return .done
    }

    /// Filled pixels of a gauge with `inner` px of track; the front row uses 38 (§5.3).
    public static func gaugeFill(_ progress: Double, inner: Int = 38) -> Int {
        Int((Double(inner) * min(1, max(0, progress))).rounded(.down))
    }

    /// Days since 1970-01-01 in the calendar's local time zone.
    public static func daySerial(_ date: Date, calendar: Calendar) -> Int {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(identifier: "UTC")!
        let local = utc.date(from: calendar.dateComponents([.year, .month, .day], from: date))!
        return Int((local.timeIntervalSince1970 / 86400).rounded(.down))
    }
}

/// One persisted town: tallies, buildings and the construction clock (§3–§5).
public struct TownState: Codable {
    public struct Item {
        /// nil for a plain folder: it has no shop kind and only counts toward cottages.
        public let kind: BuildingKind?
        public let tier: Tier
        public init(_ kind: BuildingKind?, _ tier: Tier) {
            precondition(kind != .cottage, "cottages are ordered, never accepted")
            self.kind = kind
            self.tier = tier
        }
    }

    public let key: Data
    public private(set) var accepted = 0
    public private(set) var perKind: [BuildingKind: Int] = [:]
    var tierBuckets: [BuildingKind: [Tier]] = [:]
    var day = Int.min
    var dayAccepted = 0
    public private(set) var buildings: [Building] = []
    public private(set) var built = 0
    public private(set) var population = 1
    public private(set) var clock: Date

    public init(key: Data, now: Date) {
        self.key = key
        clock = now
    }

    public var slots: Int { Rules.slots(population: population) }

    /// Credits one confirmed cleanup: at most 30 per cleanup and 60 per local day, rotated across families
    /// from the day's start family. Returns how many items were credited.
    @discardableResult
    public mutating func accept(_ items: [Item], at now: Date, calendar: Calendar = .current) -> Int {
        advance(to: now)
        let today = Rules.daySerial(now, calendar: calendar)
        if today > day {
            day = today
            dayAccepted = 0
        }
        let take = min(items.count, Rules.perJob, max(0, Rules.perDay - dayAccepted))
        for item in Self.rotate(items, day: today).prefix(take) {
            accepted += 1
            if accepted % 3 == 0 { order(.cottage, .s) }
            guard let kind = item.kind else { continue }
            perKind[kind, default: 0] += 1
            tierBuckets[kind, default: []].append(item.tier)
            if perKind[kind]! % 10 == 0 {
                // Lower median of the ten (5th of S<M<L), then clear that kind's bucket (§3.2).
                order(kind, tierBuckets[kind]!.sorted()[4])
                tierBuckets[kind] = []
            }
        }
        dayAccepted += take
        startQueued(at: clock)
        return take
    }

    static func rotate(_ items: [Item], day: Int) -> [Item] {
        let families = Family.allCases
        var groups = families.map { f in items.filter { ($0.kind?.family ?? .other) == f }[...] }
        var out: [Item] = []
        var f = ((day % families.count) + families.count) % families.count
        while out.count < items.count {
            if let next = groups[f].popFirst() { out.append(next) }
            f = (f + 1) % families.count
        }
        return out
    }

    /// Queues one building: reserves the next free lot, front row first then ever further back,
    /// and fixes its design once.
    mutating func order(_ kind: BuildingKind, _ tier: Tier) {
        let taken = Set(buildings.map(\.lot))
        let lot = (0...).lazy.flatMap(Layout.lots(row:)).first { !taken.contains($0) }!
        let spec = Layout.row(lot.row)
        let neighbors = (buildings.last { $0.design.kind == kind }.map { [$0.design] } ?? [])
            + buildings.filter { $0.lot.row == lot.row }
                .sorted { abs(spec.tileX($0.lot.column) - spec.tileX(lot.column)) < abs(spec.tileX($1.lot.column) - spec.tileX(lot.column)) }
                .prefix(2).map(\.design)
        let serial = buildings.count + 1
        // shortcut: an exhausted outline cycle drops the order instead of keeping a design-wait entry;
        // needs 17,666 buildings of one kind and tier, add the wait entry if a town ever gets there.
        guard let design = Generator.design(key: key, serial: serial, kind: kind, tier: tier,
                                            used: Set(buildings.map(\.design.outline.mask)), neighbors: neighbors) else { return }
        buildings.append(Building(serial: serial, design: design, lot: lot, ordered: clock))
    }

    mutating func startQueued(at t: Date) {
        while buildings.filter({ $0.start != nil && !$0.done }).count < slots,
              let i = buildings.firstIndex(where: { $0.start == nil }) {
            let busy = Set(buildings.filter { $0.start != nil && !$0.done }.compactMap(\.worker))
            let start = max(t, buildings[i].ordered)
            buildings[i].start = start
            buildings[i].end = start.addingTimeInterval(buildings[i].duration)
            buildings[i].worker = (0..<population).first { !busy.contains($0) }
        }
    }

    /// Replays completions in time order (ties by serial), applying migrations and starting queued work
    /// at the moment a slot frees. A clock that moved backwards never rewinds progress (§5.3).
    public mutating func advance(to now: Date) {
        startQueued(at: clock)
        while let t = buildings.filter({ $0.start != nil && !$0.done }).compactMap(\.end).min(), t <= now {
            for i in buildings.indices where buildings[i].start != nil && !buildings[i].done && buildings[i].end == t {
                buildings[i].done = true
                built += 1
                population += Rules.arrivals(built: built)
            }
            clock = max(clock, t)
            startQueued(at: t)
        }
        clock = max(clock, now)
    }
}

public extension TownState {
    /// nil when there is no town to continue. A file that exists but can't be decoded is first moved aside
    /// (`<name>.unreadable-<timestamp>`), so the fresh town saved in its place never overwrites it.
    static func load(from url: URL) -> TownState? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        if let town = try? JSONDecoder().decode(TownState.self, from: data) { return town }
        try? FileManager.default.moveItem(at: url, to: url.appendingPathExtension("unreadable-\(Int(Date().timeIntervalSince1970))"))
        return nil
    }

    func save(to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(self).write(to: url, options: .atomic)
    }

    static func randomKey() -> Data {
        var rng = SystemRandomNumberGenerator()
        return Data((0..<16).map { _ in UInt8.random(in: 0...255, using: &rng) })
    }

    static let demoKey = Data("sprout-demo-key!".utf8)

    /// One synthetic cleanup of 30 items (never real files).
    static let demoBatch: [Item] =
        Array(repeating: Item(.photoStudio, .m), count: 8) + Array(repeating: Item(.bookstore, .s), count: 6)
        + Array(repeating: Item(.warehouse, .m), count: 5) + Array(repeating: Item(.workshop, .l), count: 4)
        + Array(repeating: Item(.designOffice, .s), count: 4) + Array(repeating: Item(.cinema, .l), count: 3)

    /// Example town with a fixed synthetic key: three past days of cleanups plus one just now, so it shows
    /// finished streets and live construction.
    static func demo(now: Date, calendar: Calendar = .current) -> TownState {
        var town = TownState(key: demoKey, now: now.addingTimeInterval(-3 * 86400 - 60))
        for d in (0...3).reversed() {
            town.accept(demoBatch, at: now.addingTimeInterval(-Double(d) * 86400 - 45), calendar: calendar)
        }
        town.advance(to: now)
        return town
    }
}
