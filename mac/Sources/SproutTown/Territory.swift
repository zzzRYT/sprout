import CryptoKit
import Foundation

public enum Land: String, Codable, CaseIterable {
    case valley, river, hill

    public var title: String {
        switch self {
        case .valley: return "들꽃 골짜기"
        case .river: return "강 건너 나루"
        case .hill: return "언덕 너머"
        }
    }
}

public struct Clearing: Codable, Equatable {
    public enum Project: String, Codable { case forest, bridge }
    public let project: Project
    public let start: Date
    public var end: Date { start + 8 }
    public var title: String { project == .forest ? "뒤편 숲 개간" : "강 위 다리 놓기" }
}

public enum LandmarkKind: String, Codable, CaseIterable {
    case great, manor, chapel, market, guild, townhall, keep, cathedral, castle

    public var threshold: Int {
        switch self {
        case .great: return 3
        case .manor: return 5
        case .chapel: return 7
        case .market: return 10
        case .guild: return 14
        case .townhall: return 19
        case .keep: return 25
        case .cathedral: return 32
        case .castle: return 44
        }
    }

    public var title: String {
        switch self {
        case .great: return "합벽 큰집"
        case .manor: return "안뜰 저택"
        case .chapel: return "교회당"
        case .market: return "시장 회관"
        case .guild: return "길드 회관"
        case .townhall: return "시청"
        case .keep: return "영주 성채"
        case .cathedral: return "대성당"
        case .castle: return "성"
        }
    }

    public var size: Tier {
        switch self {
        case .great, .chapel, .market, .guild: return .s
        case .manor, .townhall, .keep: return .m
        case .cathedral, .castle: return .l
        }
    }

    // Prefer the local trade's architectural family within the unlocked
    // designs. A town with no captures from a listed app follows the population order.
    static func preferences(for kind: BuildingKind?) -> [LandmarkKind] {
        switch kind {
        case .bookstore, .recordShop: return [.cathedral, .chapel, .townhall, .guild]
        case .photoStudio: return [.cathedral, .guild, .chapel, .townhall]
        case .cinema: return [.castle, .townhall, .market, .keep]
        case .generalStore, .warehouse: return [.castle, .market, .guild, .keep]
        case .workshop: return [.castle, .keep, .guild, .market]
        case .designOffice: return [.castle, .guild, .townhall, .keep]
        case .postOffice: return [.cathedral, .townhall, .market, .chapel]
        default: return []
        }
    }
}

public struct Landmark: Codable, Equatable {
    /// Negative IDs share the wallpaper picker with the positive order serials.
    public let serial: Int
    public let type: LandmarkKind
    public let identity: BuildingKind?
    public let seed: UInt32
    public let artVersion: String
    public let land: Land
    public let lines: [Int]
    public let x: Double
    public let consumed: [Int]
    public let ordered: Date
    public let start: Date
    public let end: Date
    public let generation: Int
    public internal(set) var demolition: Date?

    public var name: String {
        guard let identity else { return type.title }
        return "\(identity.displayName) 거리의 \(type.title)"
    }

    init(key: Data, serial: Int, site: MergeSite, land: Land, identity: BuildingKind?, at time: Date, generation: Int) {
        self.serial = serial
        self.identity = identity
        self.generation = generation
        self.land = land
        type = site.type
        lines = site.lines
        x = site.x
        consumed = site.consumed
        ordered = time
        start = time + Rules.collapseDuration + Double(consumed.count - 1) * Rules.collapseSpacing
        end = start + [5.0, 6.5, 8.0][type.size.rawValue]
        artVersion = site.version ?? "landmarks-1"
        var hash = SHA256()
        hash.update(data: key)
        hash.update(data: Data("\(serial)|\(type.rawValue)|\(artVersion)".utf8))
        if generation > 0 { hash.update(data: Data("|rebuild|\(generation)".utf8)) }
        seed = hash.finalize().prefix(4).reduce(0) { $0 << 8 | UInt32($1) }
    }
}

struct MergeSite: Decodable {
    let version: String?
    let type: LandmarkKind
    let lines: [Int]
    let x: Double
    let consumed: [Int]
}

/// Where the saved lots of one land stand in the lanes (JS/lanes.js).
struct LanePlan: Decodable {
    struct Move: Decodable {
        let lines: [Int]
        let x: Double
    }
    static let lots = 114
    /// Address of each lot, in the order the lots were first built on.
    let slots: [Int]
    /// Landmarks merged on the streets of 0.4, by serial.
    let moved: [Int: Move]
    /// Lots a landmark stands on beyond the end of its new block, at the far end of the town.
    let far: [Int]
}

extension TownState {
    /// nil when a saved town is too large, or was rebuilt too irregularly, for the lanes. It keeps its original streets.
    func lanePlan(_ region: Land) -> LanePlan? {
        let first = buildings.indices.filter { buildings[$0].land == region && buildings[$0].generation == nil }, lots = first.map { buildings[$0].lot }
        guard lots.count <= LanePlan.lots else { return nil }
        let old = monuments.filter { $0.land == region && $0.artVersion == "landmarks-1" }
        guard !old.isEmpty else {
            // A house stands at the number of its order, so houses rebuilt in between leave addresses out. Those past the last
            // address take the ones left out, and no house ever moves.
            var spare = Set(0..<LanePlan.lots).subtracting(first).sorted()[...]
            return LanePlan(slots: first.map { $0 < LanePlan.lots ? $0 : spare.removeFirst() }, moved: [:], far: [])
        }
        let order = Dictionary(uniqueKeysWithValues: lots.enumerated().map { ($1, $0) })
        return PixelEngine.lanePlan(lots: order.count, monuments: old.map { lm in
            ["serial": lm.serial, "type": lm.type.rawValue, "size": lm.type.size.label, "version": lm.artVersion,
             "lots": lm.consumed.compactMap { order[buildings[$0 - 1].lot] }]
        })
    }

    public var land: Land { selectedLand ?? .valley }
    public var monuments: [Landmark] { landmarks ?? [] }
    public var projects: [Clearing] { clearings ?? [] }
    public var openLands: [Land] {
        if let preservedTravel { return preservedTravel ? Land.allCases : [.valley] }
        if selectedLand != nil && selectedLand != .valley || buildings.contains(where: { $0.land != .valley }) { return Land.allCases }
        guard let bridge = projects.last, bridge.project == .bridge, bridge.end <= clock,
              monuments.contains(where: { $0.type.size >= .m && $0.end <= clock }) else { return [.valley] }
        return Land.allCases
    }

    @discardableResult
    public mutating func select(_ land: Land) -> Bool {
        guard openLands.contains(land) else { return false }
        selectedLand = land
        return true
    }

    /// The trade most counted captures belong to. A town whose leader holds under 40% of them has no one
    /// trade to be known for and builds the general landmarks.
    var leadingKind: BuildingKind? {
        // Case order is the stable tie-breaker, including after JSON round trips.
        let lead = BuildingKind.allCases.filter { perKind[$0, default: 0] > 0 }
            .max { perKind[$0, default: 0] < perKind[$1, default: 0] }
        guard let lead, perKind[lead, default: 0] * 5 >= perKind.values.reduce(0, +) * 2 else { return nil }
        return lead
    }

    // Public works run alongside the ordinary FIFO. They use a spare resident
    // and never count as an extra completion or create a migration feedback loop.
    mutating func develop(at t: Date) {
        guard population >= 3 else { return }
        if landmarks == nil { landmarks = [] }
        guard monuments.last.map({ $0.end <= t }) ?? true else { return }
        let available = LandmarkKind.allCases.filter { $0.threshold <= population }
        let existing = monuments.filter { $0.demolition == nil }
        guard existing.count < available.count else { return }
        let identity = leadingKind
        let preferred = LandmarkKind.preferences(for: identity)
        // Common housing milestones precede specialisation. Save the
        // other blocks for this trade instead of consuming every unlocked
        // type in threshold order regardless of the leading kind.
        let catalogue = preferred.isEmpty ? Array(available.reversed()) : preferred + [.manor, .great]
        let kinds = catalogue.filter { kind in
            guard available.contains(kind), !existing.contains(where: { $0.type == kind }) else { return false }
            // A demolition must not trigger a replacement on an unrelated
            // street when only the first of its lots has been rebuilt.
            guard let retired = monuments.last(where: { $0.type == kind }) else { return true }
            let current = lots
            return retired.consumed.allSatisfy { current[buildings[$0 - 1].lot].canDemolish }
        }
        guard !kinds.isEmpty else { return }
        for region in [land] + openLands.filter({ $0 != land }) {
            guard let site = PixelEngine.mergeSite(in: self, region: region, kinds: kinds) else { continue }
            let generation = monuments.filter { $0.land == region && $0.lines == site.lines }.count
            let landmark = Landmark(key: key, serial: -(monuments.count + 1), site: site, land: region,
                                    identity: identity, at: t, generation: generation)
            for serial in site.consumed { buildings[serial - 1].mergedInto = landmark.serial }
            landmarks?.append(landmark)
            break
        }
    }
}
