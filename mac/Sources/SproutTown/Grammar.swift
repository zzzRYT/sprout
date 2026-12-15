import CryptoKit
import Foundation

/// Side wing: width 0 means none (§4 ③).
public struct Wing: Hashable, Codable {
    public let width: Int
    public let height: Int
}

public enum Region: UInt8 {
    case empty, foundation, body, wing, roof, chimney, sign
}

/// One building silhouette in the 64×64 grammar: origin top-left, ground at y=60 (§4).
public struct Outline: Hashable {
    public let roof: [Int]
    public let left: Wing
    public let right: Wing
    public let bodyHeight: Int
    /// Cottage chimney stem x (12 or 48); nil for shops.
    public let chimneyX: Int?

    public var top: Int { 60 - bodyHeight }

    public func region(x: Int, y: Int) -> Region {
        let t = top
        if (60...63).contains(y) { return (8...55).contains(x) ? .foundation : .empty }
        if (12...51).contains(x), (t...59).contains(y) { return .body }
        if left.width > 0, (12 - left.width...11).contains(x), (60 - left.height...59).contains(y) { return .wing }
        if right.width > 0, (52..<52 + right.width).contains(x), (60 - right.height...59).contains(y) { return .wing }
        if (8...55).contains(x), y < t, y >= t - roof[(x - 8) / 4] { return .roof }
        if let cx = chimneyX {
            let capX = cx == 12 ? 8 : 48
            if (8...11).contains(y), (capX..<capX + 8).contains(x) { return .chimney }
            if (cx..<cx + 4).contains(x), y >= 12, y < t - roof[(cx - 8) / 4] { return .chimney }
        }
        return .empty
    }

    /// 64 rows of 64 bits (bit x = column x): the 512-byte uniqueness key (§4 step 3).
    /// Kept as [UInt64] because Foundation's Data hash only reads a short prefix, which is all zeros here.
    public var mask: [UInt64] {
        func strip(_ x: Int, _ w: Int) -> UInt64 { ((1 << UInt64(w)) - 1) << UInt64(x) }
        var rows = [UInt64](repeating: 0, count: 64)
        let t = top
        for (i, h) in roof.enumerated() { for y in t - h..<t { rows[y] |= strip(8 + 4 * i, 4) } }
        for (x, w, h) in [(12, 40, bodyHeight), (12 - left.width, left.width, left.height), (52, right.width, right.height)] where w > 0 {
            for y in 60 - h..<60 { rows[y] |= strip(x, w) }
        }
        for y in 60..<64 { rows[y] = strip(8, 48) }
        if let cx = chimneyX {
            for y in 8..<12 { rows[y] |= strip(cx == 12 ? 8 : 48, 8) }
            for y in 12..<t - roof[(cx - 8) / 4] { rows[y] |= strip(cx, 4) }
        }
        return rows
    }
}

public enum Grammar {
    public static let ruleVersion = "mac-1"

    /// 12 roof cells of height 4 or 8, lexicographic; runs ≥2 cells, ≤3 height changes. 146 roofs.
    public static let roofs: [[Int]] = (0..<4096).compactMap { code in
        let r = (0..<12).map { code >> (11 - $0) & 1 == 1 ? 8 : 4 }
        var runs: [Int] = []
        for (i, h) in r.enumerated() {
            if i > 0, r[i - 1] == h { runs[runs.count - 1] += 1 } else { runs.append(1) }
        }
        return runs.count <= 4 && runs.min()! >= 2 ? r : nil
    }

    /// none → width → height: 11 per side.
    public static let wings: [Wing] = [Wing(width: 0, height: 0)]
        + [4, 8].flatMap { w in stride(from: 8, through: 24, by: 4).map { Wing(width: w, height: $0) } }

    public static var shopOutlineCount: Int { roofs.count * wings.count * wings.count }

    public static func candidateCount(_ kind: BuildingKind) -> Int {
        kind == .cottage ? shopOutlineCount * 2 : shopOutlineCount
    }

    public static func outline(kind: BuildingKind, tier: Tier, index: Int) -> Outline {
        let n = shopOutlineCount
        let i = index % n
        return Outline(
            roof: roofs[i / (wings.count * wings.count)],
            left: wings[i / wings.count % wings.count],
            right: wings[i % wings.count],
            bodyHeight: kind == .cottage ? 32 : tier.bodyHeight,
            chimneyX: kind == .cottage ? (index < n ? 12 : 48) : nil
        )
    }
}

/// Fixed shape and parts of one building, chosen once when its lot is reserved (§4 step 4–5).
public struct Design: Codable, Hashable {
    public let kind: BuildingKind
    public let tier: Tier
    public let outlineIndex: Int
    public let doorX: Int
    public let doorStyle: Int
    public let windowStyle: Int
    public let wallStyle: Int
    public let roofStyle: Int

    public var outline: Outline { Grammar.outline(kind: kind, tier: tier, index: outlineIndex) }
}

public enum Generator {
    public static let step = 7919

    static func seed(key: Data, serial: Int, kind: BuildingKind, tier: Tier) -> Data {
        var hash = SHA256()
        hash.update(data: key)
        for field in [String(serial), kind.rawValue, kind == .cottage ? "fixed" : tier.label, Grammar.ruleVersion] {
            let bytes = Data(field.utf8)
            withUnsafeBytes(of: UInt32(bytes.count).bigEndian) { hash.update(bufferPointer: $0) }
            hash.update(data: bytes)
        }
        return Data(hash.finalize())
    }

    public static func start(seed: Data, count: Int) -> Int {
        Int(seed.prefix(4).reduce(UInt32(0)) { $0 << 8 | UInt32($1) }) % count
    }

    /// Options ordered by SHA-256(seed, candidate, slot, option) so no platform RNG or string hash is involved.
    static func ranked(_ options: [Int], seed: Data, candidate: Int, slot: String) -> [Int] {
        func rank(_ option: Int) -> UInt64 {
            let digest = SHA256.hash(data: seed + Data("\(candidate)|\(slot)|\(option)".utf8))
            return digest.prefix(8).reduce(0) { $0 << 8 | UInt64($1) }
        }
        return options.sorted { rank($0) < rank($1) }
    }

    static func wallStyles(_ kind: BuildingKind) -> [Int] {
        // 0 plank, 1 ribbed metal, 2 stone/plaster, 3 lattice
        switch kind {
        case .cottage, .cinema, .bookstore: return [0, 2]
        case .workshop, .warehouse: return [1]
        case .designOffice, .photoStudio: return [3]
        case .recordShop: return [3, 2]
        case .postOffice: return [3, 0]
        case .generalStore: return [2]
        case .garage: return [1, 3]
        }
    }

    /// Walks the candidate cycle, never reusing a mask; prefers outlines that differ from `neighbors`
    /// in ≥4 roof cells and in wing layout, then a door position they don't use. nil when exhausted.
    public static func design(key: Data, serial: Int, kind: BuildingKind, tier: Tier,
                              used: Set<[UInt64]>, neighbors: [Design]) -> Design? {
        let tier = kind == .cottage ? Tier.s : tier
        let seed = seed(key: key, serial: serial, kind: kind, tier: tier)
        let count = Grammar.candidateCount(kind)
        let first = start(seed: seed, count: count)
        let others = neighbors.map(\.outline)
        var fallback: Int?
        var chosen: Int?
        for i in 0..<count {
            let c = (first + step * i) % count
            let outline = Grammar.outline(kind: kind, tier: tier, index: c)
            guard !used.contains(outline.mask) else { continue }
            if fallback == nil { fallback = c }
            let distinct = others.allSatisfy { o in
                zip(o.roof, outline.roof).filter { $0 != $1 }.count >= 4 && (o.left, o.right) != (outline.left, outline.right)
            }
            if distinct { chosen = c; break }
        }
        guard let c = chosen ?? fallback else { return nil }
        let takenDoors = Set(neighbors.map(\.doorX))
        let doors = ranked([16, 28, 40], seed: seed, candidate: c, slot: "door")
        return Design(
            kind: kind, tier: tier, outlineIndex: c,
            doorX: doors.first { !takenDoors.contains($0) } ?? doors[0],
            doorStyle: ranked([0, 1, 2], seed: seed, candidate: c, slot: "doorStyle")[0],
            windowStyle: ranked([0, 1, 2], seed: seed, candidate: c, slot: "window")[0],
            wallStyle: ranked(wallStyles(kind), seed: seed, candidate: c, slot: "wall")[0],
            roofStyle: ranked([0, 1, 2], seed: seed, candidate: c, slot: "roof")[0]
        )
    }
}
