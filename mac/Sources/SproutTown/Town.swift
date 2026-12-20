import CryptoKit
import Foundation

/// What a lot holds: the art is decided only by (kind, size, seed) in JS/pixelgen.js, so these are all that is saved.
public struct Design: Codable, Hashable {
    public let kind: BuildingKind
    public let tier: Tier
    public let seed: UInt32

    /// The seed is SHA-256(town key, serial, kind, tier), so the same town always gets the same buildings.
    public init(key: Data, serial: Int, kind: BuildingKind, tier: Tier, generation: Int = 0, attempt: Int = 0) {
        var hash = SHA256()
        hash.update(data: key)
        hash.update(data: Data("\(serial)|\(kind.rawValue)|\(tier.label)|pixelgen-2".utf8))
        // Leave all first-generation towns byte-for-byte deterministic.
        if generation > 0 { hash.update(data: Data("|rebuild|\(generation)|\(attempt)".utf8)) }
        self.kind = kind
        self.tier = tier
        seed = Data(hash.finalize()).prefix(4).reduce(0) { $0 << 8 | UInt32($1) }
    }

    /// Generator size: shops by tier; cottages are always ordered as S, so their size varies by seed instead.
    public var size: String { kind == .cottage ? ["S", "S", "M", "M", "L"][Int(seed % 5)] : tier.label }
}

public struct Building: Codable, Identifiable, Equatable {
    public let serial: Int
    public let design: Design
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
    var supplied: Bool?
    var region: Land?
    public var land: Land { region ?? .valley }
    public internal(set) var mergedInto: Int?
    public var canDemolish: Bool { done && demolition == nil && mergedInto == nil }
    public var id: Int { serial }
    public var duration: TimeInterval { isStarter == true ? 7.2 : Rules.duration(design.kind, design.tier) }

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
    public internal(set) var buildings: [Building] = []
    // Absent in pre-territory saves. The original town is always the valley.
    var landmarks: [Landmark]?
    var clearings: [Clearing]?
    var selectedLand: Land?
    public private(set) var built = 0
    public private(set) var population = 1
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

    // Counts are authoritative once a parcel has landed. Keep only recent
    // timings, with no file names, URLs or identifiers, for interrupted flights.
    struct Parcel: Codable {
        let number: Int
        let kind: BuildingKind?
        let arrival: Date
    }
    var parcels: [Parcel]?
    private var parcelHead: Int?
    private var pendingParcels: ArraySlice<Parcel>? { parcels?.dropFirst(parcelHead ?? 0) }
    private var retiredByKind: [BuildingKind: Int]?
    // Keep the bridge to JavaScript bounded regardless of the backlog.
    // Retire landed parcels only after the last sparkle and transfer.
    struct MaterialWindow {
        let items: ArraySlice<Parcel>
        let queued: Int
        let byKind: [BuildingKind: Int]
    }

    func materialWindow(at time: Date, flight: TimeInterval) -> MaterialWindow? {
        guard let parcels = pendingParcels else { return nil }
        let visible = parcels.prefix { $0.arrival.timeIntervalSince(time) <= flight }
        var counts = retiredByKind ?? perKind
        if retiredByKind == nil {
            for p in parcels { if let kind = p.kind { counts[kind, default: 0] -= 1 } }
        }
        for p in visible { if let kind = p.kind { counts[kind, default: 0] += 1 } }
        return MaterialWindow(items: visible, queued: parcels.count - visible.count, byKind: counts)
    }

    private mutating func retireParcels(at now: Date) {
        guard let pending = pendingParcels else { return }
        if retiredByKind == nil {
            retiredByKind = perKind
            for p in pending {
                if let kind = p.kind { retiredByKind?[kind, default: 0] -= 1 }
            }
        }
        var head = pending.startIndex
        for parcel in pending {
            guard now.timeIntervalSince(parcel.arrival) > Self.hold + 1 else { break }
            if let kind = parcel.kind { retiredByKind?[kind, default: 0] += 1 }
            head += 1
        }
        guard head > pending.startIndex else { return }
        // Amortize compaction instead of moving thousands of entries on
        // every landing. The JSON array remains compatible with old towns.
        if head >= pending.endIndex - head {
            parcels = Array(pending[head...])
            parcelHead = nil
        } else {
            parcelHead = head
        }
    }

    static let hold: TimeInterval = 0.38
    static let transfer: TimeInterval = 0.92
    public func isDelivering(at time: Date) -> Bool {
        guard let last = parcels?.last else { return false }
        return time.timeIntervalSince(last.arrival) < Self.hold + Self.transfer
    }

    public init(key: Data, now: Date) {
        self.key = key
        clock = now
    }

    public var slots: Int { Rules.slots(population: population) }

    /// Credit every item. Keep the existing family rotation and order thresholds.
    /// `delivery` delays the start of buildings ordered now until the materials have flown in from the Trash.
    @discardableResult
    public mutating func accept(_ items: [Item], at now: Date, delivery: TimeInterval = 0, calendar: Calendar = .current) -> Int {
        credit(items, at: now, delivery: delivery, calendar: calendar, firstArrival: nil)
    }

    mutating func credit(_ items: [Item], at now: Date, delivery: TimeInterval, calendar: Calendar,
                         firstArrival: TimeInterval?) -> Int {
        advance(to: now)
        let today = Rules.daySerial(now, calendar: calendar)
        var lots = availableLots()
        if firstArrival != nil && parcels == nil {
            parcels = []
            retiredByKind = perKind
        }
        for item in Self.rotate(items, day: today) {
            accepted += 1
            var delay = delivery
            if let firstArrival {
                let earliest = clock.addingTimeInterval(firstArrival)
                var arrival = earliest
                if let last = parcels?.last {
                    // Leave the full stack visible before reusing the first slot.
                    let full = last.number % 3 == 0 || (last.kind.map { perKind[$0, default: 0] % 10 == 0 } ?? false)
                    arrival = max(earliest, last.arrival.addingTimeInterval(0.14 + (full ? Self.hold : 0)))
                }
                if let queue = pendingParcels, queue.count >= Rules.simultaneousFlights {
                    let previous = queue[queue.endIndex - Rules.simultaneousFlights]
                    arrival = max(arrival, previous.arrival.addingTimeInterval(firstArrival))
                }
                parcels?.append(Parcel(number: accepted, kind: item.kind, arrival: arrival))
                delay = arrival.timeIntervalSince(clock) + Self.hold + Self.transfer
            }
            if accepted % 3 == 0 {
                appendOrder(.cottage, .s, delivery: delay, supplied: firstArrival != nil, lots: &lots)
            }
            guard let kind = item.kind else { continue }
            perKind[kind, default: 0] += 1
            if firstArrival == nil { retiredByKind?[kind, default: 0] += 1 }
            tierBuckets[kind, default: []].append(item.tier)
            if perKind[kind]! % 10 == 0 {
                // Lower median of the ten (5th of S<M<L), then clear that kind's bucket (§3.2).
                appendOrder(kind, tierBuckets[kind]!.sorted()[4], delivery: delay, supplied: firstArrival != nil, lots: &lots)
                tierBuckets[kind] = []
            }
        }
        startQueued(at: clock)
        return items.count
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
    /// Lifetime completions, migration and cleanup credits never rewind.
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

    // Resolve available addresses once per cleanup, not once per order.
    private struct Lots {
        var free: ArraySlice<Building>
        var next: Int
    }

    private func availableLots() -> Lots {
        let current = lots
        return Lots(free: current.filter {
            guard $0.land == land else { return false }
            let retirement = $0.mergedInto.flatMap { id in monuments.first { $0.serial == id }?.demolition }
            guard let date = $0.demolition ?? retirement else { return false }
            return clock.timeIntervalSince(date) >= Rules.collapseDuration
        }[...], next: current.count)
    }

    mutating func order(_ kind: BuildingKind, _ tier: Tier, delivery: TimeInterval = 0, starter: Bool = false) {
        freezeLegacyBuildings()
        var addresses = availableLots()
        appendOrder(kind, tier, delivery: delivery, starter: starter, supplied: false, lots: &addresses)
    }

    private mutating func appendOrder(_ kind: BuildingKind, _ tier: Tier, delivery: TimeInterval,
                                      starter: Bool = false, supplied: Bool, lots: inout Lots) {
        let serial = buildings.count + 1
        let previous = lots.free.popFirst()
        let lot = previous?.lot ?? lots.next
        if previous == nil { lots.next += 1 }
        let generation = previous.map { ($0.generation ?? 0) + 1 } ?? 0
        var design = Design(key: key, serial: serial, kind: kind, tier: tier, generation: generation)
        if generation > 0 {
            let history = buildings.filter { $0.lot == lot }.map(\.design)
            var attempt = 0
            while history.contains(where: { $0.seed == design.seed }) {
                attempt += 1
                design = Design(key: key, serial: serial, kind: kind, tier: tier, generation: generation, attempt: attempt)
            }
        }
        buildings.append(Building(serial: serial, design: design, lot: lot, ordered: clock.addingTimeInterval(delivery),
                                  generation: generation == 0 ? nil : generation, isStarter: starter ? true : nil, supplied: supplied ? true : nil,
                                  region: previous?.land ?? land))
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
        retireParcels(at: now)
        if (population >= 2 && clearings == nil) || (population >= 3 && landmarks == nil) { develop(at: clock) }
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
    }
}

public extension TownState {
    /// nil when there is no town to continue. A file that exists but can't be read or decoded is first moved
    /// aside (`<name>.unreadable-<timestamp>`), so the fresh town saved in its place never overwrites it.
    static func load(from url: URL) -> TownState? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        if let data = try? Data(contentsOf: url), let town = try? JSONDecoder().decode(TownState.self, from: data) { return town }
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
