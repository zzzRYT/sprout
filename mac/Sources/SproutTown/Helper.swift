import CryptoKit
import Foundation

/// What a day at the computer is made of. Only how long and how often is known, never which keys, words or apps.
/// All of it brings materials, and what the user does most is the trade that opens next.
public enum Habit: Int, CaseIterable {
    /// Seconds with the keys, the mouse buttons, the scroll wheel, and at the computer with none of them.
    case typing, pressing, reading, watching
    /// Times the clipboard changed, and times another app came to the front.
    case carrying, visiting

    public var name: String { ["쓰기", "누르기", "읽기", "보기", "옮기기", "오가기"][rawValue] }
    public var kind: BuildingKind { [.workshop, .designOffice, .bookstore, .cinema, .warehouse, .postOffice][rawValue] }
    /// How much of it earns a material. Watching is paid as time at the computer alone.
    var perMaterial: Double { [300, 300, 300, .infinity, 1, 20][rawValue] }
    /// An ordinary day of it, to weigh a handful of copies against an hour of typing.
    var ordinary: Double { [2400, 2400, 1800, 10800, 30, 200][rawValue] }
}

/// The user as one more pair of hands in the town. These are the whole rules of the game, on the town's own clock and
/// without a screen: the town grows by what the user does anyway (`record`, `grow`), and the wallpaper, the game window
/// and the menu bar all send the same `Help`, show the `Reply`, and need only `TownState.board` to draw it.
public struct Helper: Codable, Equatable {
    /// What a resident would like for the town. It waits as long as it takes, and turning it down costs nothing.
    public struct Wish: Codable, Identifiable, Equatable {
        public let id: Int
        public let resident: Int
        /// nil wishes for a feast.
        public let kind: BuildingKind?
        public let tier: Tier
        public var cost: Int {
            switch kind {
            case nil: return Rules.feastCost
            case .cottage: return Rules.cottageCost
            default: return Rules.shopCost[tier.rawValue]
            }
        }
    }

    /// A small mishap at the edge of town, for whoever comes by. At most two wait, however long nobody looks.
    public struct Favor: Codable, Identifiable, Equatable {
        public enum Kind: String, Codable, CaseIterable { case sheep, log, cart, kitten }
        public let id: Int
        public let kind: Kind
        public internal(set) var helped: Date?
    }

    public internal(set) var wishes: [Wish] = []
    public internal(set) var favors: [Favor] = []
    /// Everything the residents were ever glad about. Never spent and never lost.
    public internal(set) var thanks = 0
    public internal(set) var lastThanks: Date?
    public internal(set) var feast: Date?
    /// Everything the user ever did at the computer, by `Habit`. Like the rest below, absent before the town took after it.
    var habits: [Double]?
    /// The part of the next material that is already earned.
    var spare: Double?
    /// When the user was last seen at work, and for how long since the last break.
    var seen: Date?
    var streak: TimeInterval?
    var nextFavor: Date
    var issued = 0

    init(nextFavor: Date) { self.nextFavor = nextFavor }

    mutating func number() -> Int { issued += 1; return issued }

    /// What the town puts up as the thanks add up.
    public static let stages: [(name: String, thanks: Int)] = [("꽃길", 10), ("깃발줄", 30), ("봇짐장수", 60), ("등불", 100)]
    public var stage: Int { Self.stages.filter { thanks >= $0.thanks }.count }
}

public extension Rules {
    /// Seconds at the computer that earn a material, on top of what the hands do. `workAlone` where nothing else about
    /// the day can be seen, as in a browser.
    static let work: TimeInterval = 900, workAlone: TimeInterval = 300
    /// Coming back from a break of `pause` or longer, after `streak` at work since the last one.
    static let breakReward = 3, pause: TimeInterval = 300, streak: TimeInterval = 1500
    static let favorReward = 3
    /// Shops by size.
    static let cottageCost = 5, shopCost = [8, 12, 16], feastCost = 30
    static let favorThanks = 1, wishThanks = 2, feastThanks = 5
    /// Word gets around: every so many thanks someone new moves in.
    static let newcomerThanks = 15
    static let wishes = 3, favors = 2
    static let feastDuration: TimeInterval = 1800
    /// How long a favor stays in the picture after it was done, to see it through.
    static let farewell: TimeInterval = 5
}

/// Everything the user can do for the town by hand. None of it is needed for the town to grow.
public enum Help: Equatable {
    /// Hear this wish first, or another one instead.
    case prefer(Int), pass(Int)
    case tend(Int)
}

/// What came of it, ready to show.
public struct Reply: Equatable {
    public let text: String
    /// Materials won or spent.
    public let materials: Int
    /// Index of the building this ordered.
    public var building: Int?
}

public extension TownState {
    /// What gathers by itself is spent by itself: the residents see to the first wish that has room, once there is enough
    /// for it. Returns one building or feast at a time; whoever shows the town calls this after every tick until nil.
    /// `delivery` is how long a screen takes to fly the materials to the lot.
    mutating func grow(delivery: (BuildingKind) -> TimeInterval = { _ in 0 }) -> Reply? {
        guard let least = helper?.wishes.map(\.cost).min(), materials >= least,
              let wish = wished, materials >= wish.cost else { return nil }
        helper!.wishes.removeAll { $0.id == wish.id }
        stock = materials - wish.cost
        var text = "\(name(of: wish.resident)): 잔치다! 모두 광장으로 모여요.", building: Int?
        if let kind = wish.kind {
            text = "\(name(of: wish.resident)): 고마워요! 바로 지으러 갈게요."
            order(kind, wish.tier, delivery: delivery(kind))
            building = buildings.count - 1
            buildings[buildings.count - 1].patron = wish.resident
            if kind != .cottage { perKind[kind, default: 0] += 1 }
        } else {
            helper!.feast = clock
        }
        text += thank(wish.kind == nil ? Rules.feastThanks : Rules.wishThanks)
        startQueued(at: clock)
        restock()
        return Reply(text: text, materials: -wish.cost, building: building)
    }

    /// The wish the materials are being saved for.
    private var wished: Helper.Wish? {
        let room = vacancies > 0
        return helper?.wishes.first { $0.kind == nil || room }
    }

    /// The one way in for the user's help. nil when it no longer applies: already done, or no room. `date` only files it
    /// under a day in the journal; the caller has already ticked the town.
    @discardableResult
    mutating func help(_ help: Help, at date: Date, calendar: Calendar = .current) -> Reply? {
        defer { restock() }
        switch help {
        case .prefer(let id):
            guard let i = helper?.wishes.firstIndex(where: { $0.id == id }), helper!.wishes[i].kind == nil || vacancies > 0 else { return nil }
            let wish = helper!.wishes.remove(at: i)
            helper!.wishes.insert(wish, at: 0)
            return Reply(text: "\(name(of: wish.resident))의 부탁부터 들어줄게요.", materials: 0)

        case .pass(let id):
            guard helper?.wishes.contains(where: { $0.id == id }) == true else { return nil }
            helper!.wishes.removeAll { $0.id == id }
            return Reply(text: "괜찮아요. 다른 이웃의 부탁을 들어 볼게요.", materials: 0)

        case .tend(let id):
            guard let i = helper?.favors.firstIndex(where: { $0.id == id && $0.helped == nil }) else { return nil }
            helper!.favors[i].helped = clock
            helper!.nextFavor = max(helper!.nextFavor, clock.addingTimeInterval(600))
            let kind = helper!.favors[i].kind
            record(.helped(Rules.favorReward), at: date, calendar: calendar)
            return Reply(text: kind.done + thank(Rules.favorThanks), materials: Rules.favorReward)
        }
    }

    /// Returns what else to tell about it.
    private mutating func thank(_ count: Int) -> String {
        let before = helper!.thanks / Rules.newcomerThanks
        helper!.thanks += count
        helper!.lastThanks = clock
        let came = helper!.thanks / Rules.newcomerThanks - before
        guard came > 0 else { return "" }
        population += came
        develop(at: clock)
        startQueued(at: clock)
        return " 소문을 듣고 새 이웃이 이사 왔어요."
    }

    internal mutating func meetHelper() {
        if helper == nil { helper = Helper(nextFavor: clock.addingTimeInterval(60)) }
    }

    /// Residents keep three wishes up, and now and then something goes wrong outside the town. Called as the clock moves.
    internal mutating func restock() {
        guard built > 0 else { return }
        meetHelper()
        while helper!.wishes.count < Rules.wishes {
            let wish = nextWish()
            helper!.wishes.append(wish)
        }
        // A full town can still feast.
        if !helper!.wishes.contains(where: { $0.kind == nil }), vacancies == 0 {
            let feast = feastWish()
            helper!.wishes[Rules.wishes - 1] = feast
        }
        let now = clock
        func gone(_ favor: Helper.Favor) -> Bool {
            guard let helped = favor.helped else { return false }
            return now.timeIntervalSince(helped) > Rules.farewell
        }
        let staying = helper!.favors.filter { !gone($0) }
        if staying.count < helper!.favors.count { helper!.favors = staying }
        // Both spots fill up over a long absence, and no more than that.
        while clock >= helper!.nextFavor, helper!.favors.filter({ $0.helped == nil }).count < Rules.favors {
            let shown = helper!.favors.map(\.kind)
            let free = Helper.Favor.Kind.allCases.filter { !shown.contains($0) }
            let id = helper!.number()
            helper!.favors.append(.init(id: id, kind: free[pick(id, 1) % free.count]))
            helper!.nextFavor += TimeInterval(1500 + pick(id, 2) % 1200)
        }
    }

    private mutating func feastWish() -> Helper.Wish {
        let id = helper!.number()
        return .init(id: id, resident: pick(id, 3) % population, kind: nil, tier: .s)
    }

    private mutating func nextWish() -> Helper.Wish {
        let id = helper!.number(), wished = helper!.wishes
        let resident = (0..<population).map { (pick(id, 3) + $0) % population }.first { r in !wished.contains { $0.resident == r } } ?? 0
        if helper!.stage > 0, pick(id, 4) % 7 == 0, !wished.contains(where: { $0.kind == nil }) {
            return .init(id: id, resident: resident, kind: nil, tier: .s)
        }
        if shortage > 0, !wished.contains(where: { $0.kind == .cottage }) || pick(id, 5) % 4 == 0 {
            return .init(id: id, resident: resident, kind: .cottage, tier: .s)
        }
        // Trades share the town as the user's day is shared. Before much is known of it, the ones the town has least of come up.
        var standing: [BuildingKind: Int] = [:]
        for building in buildings where building.demolition == nil && building.mergedInto == nil { standing[building.design.kind, default: 0] += 1 }
        let ranked = Habit.allCases.filter { habit in !wished.contains { $0.kind == habit.kind } }.map { habit in
            (kind: habit.kind, claim: (days(of: habit) + 1) / Double(standing[habit.kind, default: 0] + 1), chance: pick(id, 6, habit.kind.rawValue) % 1000)
        }
        let kind = ranked.min { ($1.claim, $0.chance, $0.kind.rawValue) < ($0.claim, $1.chance, $1.kind.rawValue) }!.kind
        return .init(id: id, resident: resident, kind: kind, tier: Tier(rawValue: pick(id, 7) % 3)!)
    }

    /// How many ordinary days' worth of a habit the town has seen.
    private func days(of habit: Habit) -> Double { (helper?.habits?[habit.rawValue] ?? 0) / habit.ordinary }

    /// The same town always wishes for the same things.
    private func pick(_ id: Int, _ salt: Int, _ word: String = "") -> Int {
        var hash = SHA256()
        hash.update(data: key)
        hash.update(data: Data("helper/\(id)/\(salt)/\(word)".utf8))
        return hash.finalize().prefix(4).reduce(0) { $0 << 8 | Int($1) }
    }

    func name(of resident: Int) -> String {
        Self.names[(resident + Int(key.first ?? 0)) % Self.names.count]
    }
    private static let names = ["가온", "나래", "다솜", "라온", "마루", "보리", "새봄", "아라", "이든", "하늘", "가람", "누리", "도담", "로아", "미르", "별하",
                                "소담", "아람", "예솔", "해솔", "겨울", "노을", "도란", "루다", "바다", "빛찬", "솔이", "아토", "은결", "한결"]

    var feasting: Bool { helper?.feast.map { clock.timeIntervalSince($0) < Rules.feastDuration } ?? false }
}

extension Helper.Favor.Kind {
    var request: String {
        switch self {
        case .sheep: return "양 한 마리가 울타리 밖에 있어요"
        case .log: return "쓰러진 나무가 흙길을 막았어요"
        case .cart: return "수레바퀴가 빠졌어요"
        case .kitten: return "고양이가 다리 난간에서 못 내려와요"
        }
    }
    var done: String {
        switch self {
        case .sheep: return "양을 목장에 데려다줬어요."
        case .log: return "나무를 치우고 목재로 챙겼어요."
        case .cart: return "바퀴를 끼웠어요. 수레꾼이 자재를 나눠 줬어요."
        case .kitten: return "고양이가 무사히 내려왔어요."
        }
    }
}

/// The town's side of the game in words and numbers: what any screen shows, in the order it shows it.
public struct Board: Equatable {
    public struct Line: Identifiable, Equatable {
        public let id: Int
        /// Who asks; nil for favors.
        public let who: String?
        public let text: String
        public let cost: Int
        /// Nowhere to build it right now.
        public let crowded: Bool
    }
    public let materials: Int
    public let thanks: Int
    /// In the order they will be seen to.
    public let wishes: [Line]
    /// The one the materials are being saved for.
    public let current: Int?
    public let favors: [Line]
    /// What the user does most, by the measure of an ordinary day.
    public let habit: Habit?
    /// What the town puts up next, and how much more thanks that takes.
    public let next: (name: String, thanks: Int)?
    public let feasting: Bool

    public static func == (a: Board, b: Board) -> Bool {
        a.materials == b.materials && a.thanks == b.thanks && a.wishes == b.wishes && a.favors == b.favors && a.habit == b.habit && a.feasting == b.feasting
    }
}

public extension TownState {
    var board: Board {
        let h = helper ?? Helper(nextFavor: clock), full = vacancies == 0
        return Board(
            materials: materials, thanks: h.thanks,
            wishes: h.wishes.map { .init(id: $0.id, who: name(of: $0.resident), text: Self.words($0), cost: $0.cost, crowded: $0.kind != nil && full) },
            current: h.wishes.first { $0.kind == nil || !full }?.id,
            favors: h.favors.filter { $0.helped == nil }.map { .init(id: $0.id, who: nil, text: $0.kind.request, cost: 0, crowded: false) },
            habit: Habit.allCases.filter { days(of: $0) > 0 }.max { days(of: $0) < days(of: $1) },
            next: Helper.stages.first { h.thanks < $0.thanks }.map { ($0.name, $0.thanks - h.thanks) },
            feasting: feasting)
    }

    private static func words(_ wish: Helper.Wish) -> String {
        guard let kind = wish.kind else { return "다 함께 잔치를 열고 싶어요" }
        let size = ["아담한 ", "", "커다란 "][wish.tier.rawValue]
        switch kind {
        case .cottage: return "이웃이 살 굴뚝집이 필요해요"
        case .workshop: return size + "공방에서 무언가 만들고 싶어요"
        case .warehouse: return size + "물류창고가 있으면 든든하겠어요"
        case .designOffice: return size + "설계 사무소를 열고 싶어요"
        case .cinema: return size + "영화관에서 이야기를 보고 싶어요"
        case .bookstore: return size + "서점에서 책을 읽고 싶어요"
        case .postOffice: return size + "우체국에서 편지를 부치고 싶어요"
        default: return size + kind.displayName + "이 있으면 좋겠어요"
        }
    }
}
