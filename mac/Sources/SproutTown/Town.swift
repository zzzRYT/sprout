import CryptoKit
import Foundation

/// The underlying category still determines frontage, construction time and town identity.
public struct Design: Codable, Hashable {
    public let kind: BuildingKind
    public let tier: Tier
    public let seed: UInt32
    /// Only on buildings ordered by captures. Absent in the starter cottage and in older saves.
    public let look: Look?

    /// The seed is SHA-256(town key, serial, kind, tier), so the same town always gets the same buildings.
    public init(key: Data, serial: Int, kind: BuildingKind, tier: Tier, generation: Int = 0, attempt: Int = 0, look: Look? = nil) {
        self.look = look
        var hash = SHA256()
        hash.update(data: key)
        hash.update(data: Data("\(serial)|\(kind.rawValue)|\(tier.label)|pixelgen-2".utf8))
        // Leave all first-generation towns byte-for-byte deterministic.
        if generation > 0 { hash.update(data: Data("|rebuild|\(generation)|\(attempt)".utf8)) }
        self.kind = kind
        self.tier = tier
        seed = Data(hash.finalize()).prefix(4).reduce(0) { $0 << 8 | UInt32($1) }
    }

    public var displayName: String { look?.tag?.displayName ?? kind.displayName }

    /// Generator size: by tier. Cottages from before captures were always ordered as S, so their size varies by seed instead.
    public var size: String { kind == .cottage && look == nil ? ["S", "S", "M", "M", "L"][Int(seed % 5)] : tier.label }
}

public struct Building: Codable, Identifiable, Equatable {
    public let serial: Int
    public internal(set) var design: Design
    /// Placement order on the streets: lots fill the nearest street first, then ever further back (JS/engine.js).
    public let lot: Int
    public let ordered: Date
    public internal(set) var start: Date?
    public internal(set) var end: Date?
    public internal(set) var worker: Int?
    public internal(set) var done = false

    // Optional for towns saved before editing was available. The original
    // order stays in the ledger even when another order takes over its lot.
    public internal(set) var demolition: Date?
    public internal(set) var generation: Int?
    public internal(set) var isStarter: Bool?
    // The append-only ledger plus this cut identifies the exact neighbours
    // present when construction started, including any earlier generations on their lots.
    struct StreetSnapshot: Codable, Equatable {
        let through: Int
        let time: Date
    }
    var street: StreetSnapshot?
    /// The capture behind this building still has its text to be read, which may correct the design until it is finished.
    var pending: Bool?
    /// What stood here while under construction, before the capture's text corrected it. Neighbours finished
    /// before `until` were drawn beside this one and keep seeing it.
    struct Draft: Codable, Equatable {
        let design: Design
        let until: Date
    }
    var draft: Draft?
    var region: Land?
    public var land: Land { region ?? .valley }
    public internal(set) var mergedInto: Int?
    /// The resident who wished for it.
    public internal(set) var patron: Int?
    public var canDemolish: Bool { done && demolition == nil && mergedInto == nil }
    public var id: Int { serial }
    public var duration: TimeInterval { isStarter == true ? 7.2 : Rules.duration(design.kind, design.tier) }
    /// What the street was laid out for: the design this lot's frontage and neighbours were first drawn with.
    var footprint: Design { draft?.design ?? design }

    public func progress(at t: Date) -> Double {
        guard let start else { return 0 }
        return min(1, max(0, t.timeIntervalSince(start) / duration))
    }
}

public enum Rules {
    public static let collapseDuration: TimeInterval = 1.2
    public static let collapseSpacing: TimeInterval = 0.30
    public static let simultaneousFlights = 4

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

    /// Days since 1970-01-01 in the calendar's local time zone.
    public static func daySerial(_ date: Date, calendar: Calendar) -> Int {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(identifier: "UTC")!
        let local = utc.date(from: calendar.dateComponents([.year, .month, .day], from: date))!
        return Int((local.timeIntervalSince1970 / 86400).rounded(.down))
    }
}

public enum TownSpeed: Int, CaseIterable, Codable {
    case normal = 1, double = 2, quadruple = 4
}

/// One persisted town: tallies, buildings and the construction clock (§3–§5).
public struct TownState: Codable {
    public let key: Data
    /// Captures submitted to the town, including those received at capacity.
    public private(set) var accepted = 0
    /// Settled captures per kind of content, by the building it orders; the leading one styles later landmarks.
    public internal(set) var perKind: [BuildingKind: Int] = [:]
    public internal(set) var buildings: [Building] = []
    // Absent in pre-territory saves. The original town is always the valley.
    var landmarks: [Landmark]?
    var clearings: [Clearing]?
    var selectedLand: Land?
    public private(set) var built = 0
    public internal(set) var population = 1
    public internal(set) var journal: Journal?
    // Older saves only tracked the logs visible in the daily journal.
    var stock: Int?
    public var materials: Int { stock ?? journal?.materials ?? 0 }
    /// What the user does for the town, and what the residents ask. Absent in saves from before the game.
    public internal(set) var helper: Helper?
    public static let limit = 100
    var preservedTravel: Bool?
    public private(set) var clock: Date
    // Older saves used the same timeline for the town and the wall clock.
    // Advance the shared simulation once, even with several displays.
    private var wallClock: Date?
    private var selectedSpeed: TownSpeed?
    private var streetsFrozen: Bool?
    public var speed: TownSpeed { selectedSpeed ?? .normal }

    public func gameTime(at wall: Date, holding: Bool = false) -> Date {
        let elapsed = max(0, wall.timeIntervalSince(wallClock ?? clock))
        return clock.addingTimeInterval(elapsed * Double(holding ? 4 : speed.rawValue))
    }

    public mutating func tick(at wall: Date, holding: Bool = false) {
        let previous = wallClock ?? clock
        advance(to: gameTime(at: wall, holding: holding))
        wallClock = max(previous, wall)
    }

    public mutating func setSpeed(_ speed: TownSpeed, at wall: Date, holding: Bool = false) {
        tick(at: wall, holding: holding)
        selectedSpeed = speed
    }

    public init(key: Data, now: Date) {
        self.key = key
        clock = now
    }

    public var slots: Int { Rules.slots(population: population) }

    /// Orders one building per capture, from what is known at once. Image categories count immediately,
    /// even when the tag is still pending.
    mutating func take(_ shots: [CaptureFeatures], at now: Date, handoff: (BuildingKind) -> TimeInterval) {
        advance(to: now)
        var lots = availableLots()
        let remaining = vacancies
        for (i, shot) in shots.enumerated() {
            accepted += 1
            if shot.countsForIdentity { perKind[shot.category.kind, default: 0] += 1 }
            guard i < remaining, materials > 0 else { continue }
            stock = materials - 1
            let plan = CaptureFeatures.blend(shot)
            appendOrder(plan.kind, plan.tier, delivery: handoff(plan.kind), look: plan.look, position: plan.position,
                        pending: shot.awaitsText, lots: &lots)
        }
        startQueued(at: clock)
    }

    /// The text of the capture behind building `serial` has been read. A rule-based category now counts
    /// towards the town's identity; an image category already did in `take`. A building still under
    /// construction takes its final design. A finished one never changes.
    public mutating func settle(serial: Int, as shot: CaptureFeatures, at now: Date) {
        advance(to: now)
        guard buildings.indices.contains(serial - 1), buildings[serial - 1].pending == true else { return }
        let i = serial - 1, old = buildings[i]
        buildings[i].pending = nil
        if !shot.usesImageCategory && shot.countsForIdentity { perKind[shot.category.kind, default: 0] += 1 }
        let plan = CaptureFeatures.blend(shot)
        let design = design(serial: serial, plan.kind, plan.tier, generation: old.generation ?? 0, lot: old.lot, look: plan.look)
        guard !old.done, design != old.design else { return }
        // A tag only changes the art after street adaptation. No second
        // occupant or new frontage, and no second vote for this category.
        if shot.usesImageCategory {
            buildings[i].design = design
            return
        }
        buildings[i].draft = .init(design: old.design, until: clock)
        buildings[i].design = design
        // Its shape is decided anew, so its row is the one standing now rather than at the start of the work.
        if old.street != nil { buildings[i].street = .init(through: buildings.count, time: clock) }
        if let start = old.start { buildings[i].end = max(clock, start.addingTimeInterval(buildings[i].duration)) }
    }

    /// Most recent occupant at each original address. Serial numbers and
    /// delivery indices continue to refer to the append-only order ledger.
    public var lots: [Building] {
        var result: [Building] = []
        for building in buildings {
            if building.lot == result.count { result.append(building) }
            else { result[building.lot] = building }
        }
        return result
    }

    /// Only an explicitly confirmed, completed building can be retired.
    /// Lifetime completions, migration and received materials never rewind.
    @discardableResult
    public mutating func demolish(serial: Int, at now: Date) -> Bool {
        advance(to: now)
        let last = (buildings.compactMap(\.demolition) + monuments.compactMap(\.demolition)).max()
        let time = max(clock, last?.addingTimeInterval(Rules.collapseSpacing) ?? clock)
        if serial < 0 {
            guard let i = monuments.firstIndex(where: { $0.serial == serial && $0.land == land }),
                  monuments[i].end <= clock, monuments[i].demolition == nil else { return false }
            landmarks?[i].demolition = time
        } else {
            guard let i = buildings.firstIndex(where: { $0.serial == serial && $0.land == land }),
                  buildings[i].canDemolish else { return false }
            buildings[i].demolition = time
        }
        return true
    }

    /// How many more buildings the shown land can take: at most `limit` standing or on order, each on an address of its own.
    public var vacancies: Int {
        let addresses = buildings.lazy.filter { $0.land == land && $0.generation == nil }.count
        return max(0, min(Self.limit - occupied, availableLots().free.count + max(0, LanePlan.lots - addresses)))
    }

    // Resolve available addresses once per run of captures, not once per order.
    private struct Lots {
        var free: [Building]
        var next: Int
    }

    private func availableLots() -> Lots {
        let current = lots
        return Lots(free: current.filter {
            guard $0.land == land else { return false }
            let retirement = $0.mergedInto.flatMap { id in monuments.first { $0.serial == id }?.demolition }
            guard let date = $0.demolition ?? retirement else { return false }
            return clock.timeIntervalSince(date) >= Rules.collapseDuration
        }, next: current.count)
    }

    mutating func order(_ kind: BuildingKind, _ tier: Tier, delivery: TimeInterval = 0, starter: Bool = false) {
        freezeLegacyBuildings()
        var addresses = availableLots()
        appendOrder(kind, tier, delivery: delivery, starter: starter, lots: &addresses)
    }

    /// A rebuilt lot never repeats a design that stood on it before.
    private func design(serial: Int, _ kind: BuildingKind, _ tier: Tier, generation: Int, lot: Int, look: Look?) -> Design {
        var design = Design(key: key, serial: serial, kind: kind, tier: tier, generation: generation, look: look)
        guard generation > 0 else { return design }
        let history = buildings.filter { $0.lot == lot && $0.serial != serial }.map(\.design)
        var attempt = 0
        while history.contains(where: { $0.seed == design.seed }) {
            attempt += 1
            design = Design(key: key, serial: serial, kind: kind, tier: tier, generation: generation, attempt: attempt, look: look)
        }
        return design
    }

    /// `position` (0...1, left to right) chooses among cleared lots when there is more than one to rebuild on.
    private mutating func appendOrder(_ kind: BuildingKind, _ tier: Tier, delivery: TimeInterval,
                                      starter: Bool = false, look: Look? = nil, position: Double = 0, pending: Bool = false,
                                      lots: inout Lots) {
        let serial = buildings.count + 1
        let previous = lots.free.isEmpty ? nil
            : lots.free.remove(at: min(lots.free.count - 1, Int(position * Double(lots.free.count))))
        let lot = previous?.lot ?? lots.next
        if previous == nil { lots.next += 1 }
        let generation = previous.map { ($0.generation ?? 0) + 1 } ?? 0
        buildings.append(Building(serial: serial, design: design(serial: serial, kind, tier, generation: generation, lot: lot, look: look),
                                  lot: lot, ordered: clock.addingTimeInterval(delivery),
                                  generation: generation == 0 ? nil : generation, isStarter: starter ? true : nil,
                                  pending: pending ? true : nil, region: previous?.land ?? land))
    }

    // An older town did not record its historical context. Preserve exactly
    // the row it displayed immediately before its first edit in this version.
    private mutating func freezeLegacyBuildings() {
        guard streetsFrozen != true else { return }
        streetsFrozen = true
        for i in scheduled.indices where buildings[i].done && buildings[i].street == nil {
            buildings[i].street = .init(through: buildings.count, time: clock)
        }
    }

    // Work is assigned in serial order. The unassigned suffix may contain
    // thousands of future sites and does not need a scan on every frame.
    public var scheduled: ArraySlice<Building> {
        var low = 0, high = buildings.count
        while low < high {
            let mid = low + (high - low) / 2
            if buildings[mid].start == nil { high = mid } else { low = mid + 1 }
        }
        return buildings[..<low]
    }

    /// Orders start in serial order but can finish out of order. The lifetime
    /// completion count tells us when the backwards search can stop.
    private var workers: [Int] {
        let assigned = scheduled
        let active = assigned.count - built
        if active <= 0 { return [] }
        var result = [Int]()
        for i in assigned.indices.reversed() where !buildings[i].done {
            result.append(i)
            if result.count == active { break }
        }
        return result.reversed()
    }

    mutating func startQueued(at t: Date) {
        var i = scheduled.count
        guard i < buildings.count, i - built < slots else { return }
        var busy = Set(workers.compactMap { buildings[$0].worker })
        while busy.count < slots && i < buildings.count {
            guard let worker = (0..<population).first(where: { !busy.contains($0) }) else { break }
            busy.insert(worker)
            let start = max(t, buildings[i].ordered)
            buildings[i].start = start
            buildings[i].end = start.addingTimeInterval(buildings[i].duration)
            buildings[i].street = .init(through: buildings.count, time: start)
            buildings[i].worker = worker
            i += 1
        }
    }

    /// Replays completions in time order (ties by serial), applying migrations and starting queued work
    /// at the moment a slot frees. A clock that moved backwards never rewinds progress (§5.3).
    public mutating func advance(to now: Date) {
        freezeLegacyBuildings()
        if population >= 3 && landmarks == nil { develop(at: clock) }
        startQueued(at: clock)
        while true {
            let active = workers
            let completion = active.compactMap { buildings[$0].end }.min()
            let merge = monuments.last?.end
            let nextMerge = merge.flatMap { $0 > clock ? $0 : nil }
            guard let t = [completion, nextMerge].compactMap({ $0 }).min(), t <= now else { break }
            for i in active where buildings[i].end == t {
                buildings[i].done = true
                if buildings[i].street == nil { buildings[i].street = .init(through: buildings.count, time: t) }
                built += 1
                population += Rules.arrivals(built: built)
            }
            clock = max(clock, t)
            develop(at: clock)
            startQueued(at: t)
        }
        clock = max(clock, now)
        restock()
    }
}

public extension TownState {
    /// nil when there is no town to continue. A file that exists but can't be read or decoded is first moved
    /// aside (`<name>.unreadable-<timestamp>`), so the fresh town saved in its place never overwrites it.
    static func load(from url: URL) -> TownState? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        if let data = try? Data(contentsOf: url), var town = try? JSONDecoder().decode(TownState.self, from: data) {
            // Towns from the Trash era (0.3) keep their buildings, but their tallies counted trashed files, not captures.
            if (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["tierBuckets"] != nil {
                town.accepted = 0
                town.perKind = [:]
            }
            // Lands opened before one town became the rule stay open; no new ones do.
            if town.preservedTravel == nil {
                town.preservedTravel = town.openLands.count > 1
            }
            return town
        }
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

    /// Ten made-up captures (never a real screen), one building each.
    static let demoShots: [CaptureFeatures] = {
        let screens: [(ContentCategory, RGB, RGB)] = [
            (.other, RGB(0.95, 0.95, 0.93), RGB(0.85, 0.30, 0.25)), (.other, RGB(0.93, 0.78, 0.45), RGB(0.30, 0.60, 0.35)),
            (.code, RGB(0.12, 0.13, 0.18), RGB(0.30, 0.55, 0.95)), (.other, RGB(0.62, 0.80, 0.62), RGB(0.95, 0.78, 0.20)),
            (.chat, RGB(0.93, 0.70, 0.72), RGB(0.40, 0.40, 0.80)), (.table, RGB(0.97, 0.97, 0.96), RGB(0.25, 0.65, 0.35)),
            (.other, RGB(0.90, 0.90, 0.90), RGB(0.90, 0.60, 0.20)), (.document, RGB(0.96, 0.93, 0.85), RGB(0.80, 0.25, 0.30)),
            (.media, RGB(0.30, 0.45, 0.75), RGB(0.90, 0.85, 0.80)), (.design, RGB(0.95, 0.80, 0.45), RGB(0.55, 0.30, 0.70)),
        ]
        return screens.enumerated().map { i, screen in
            CaptureFeatures(colors: [screen.1, screen.2], x: Double(i * 37 % 100) / 100, y: Double(i * 53 % 100) / 100,
                            area: [0.05, 0.2, 0.6][i % 3], shares: [screen.0: 1])
        }
    }()

    /// Example town with a fixed synthetic key: three past days of captures plus one run just now, so it shows
    /// finished streets and live construction.
    static func demo(now: Date) -> TownState {
        var town = TownState(key: demoKey, now: now.addingTimeInterval(-3 * 86400 - 60))
        for d in (0...3).reversed() {
            town.simulateCaptures(demoShots, at: now.addingTimeInterval(-Double(d) * 86400 - 45))
        }
        town.advance(to: now)
        return town
    }
}
