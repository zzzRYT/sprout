import CryptoKit
import Foundation

/// The user as one more pair of hands in the town. These are the whole rules of the game, on the town's own clock and
/// without a screen: the wallpaper, the game window and the menu bar all send the same `Help` and show the `Reply`,
/// and `TownState.board` is all they need to draw it.
public struct Helper: Codable, Equatable {
    /// Something the user wants to get done outside the town. The words stay in the town's file on this device.
    public struct Chore: Codable, Identifiable, Equatable {
        public let id: Int
        public let title: String
        public internal(set) var done: Date?
    }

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

    public internal(set) var chores: [Chore] = []
    public internal(set) var wishes: [Wish] = []
    public internal(set) var favors: [Favor] = []
    /// Everything the residents were ever glad about. Never spent and never lost.
    public internal(set) var thanks = 0
    public internal(set) var lastThanks: Date?
    public internal(set) var feast: Date?
    /// How many moved here for what they heard about it. nil in saves from before anyone did.
    var newcomers: Int?
    var nextFavor: Date
    var issued = 0

    init(nextFavor: Date) { self.nextFavor = nextFavor }

    mutating func number() -> Int { issued += 1; return issued }

    /// What the town puts up as the thanks add up.
    public static let stages: [(name: String, thanks: Int)] = [("꽃길", 10), ("깃발줄", 30), ("봇짐장수", 60), ("등불", 100)]
    public var stage: Int { Self.stages.filter { thanks >= $0.thanks }.count }
}

public extension Rules {
    /// Materials for a finished chore, and for a favor.
    static let choreReward = 5, favorReward = 3
    /// A chore is worth a cottage. Shops by size.
    static let cottageCost = 5, shopCost = [8, 12, 16], feastCost = 30
    static let choreThanks = 1, favorThanks = 1, wishThanks = 2, feastThanks = 5
    /// Word gets around: every so many thanks someone new moves in.
    static let newcomerThanks = 10
    static let wishes = 3, favors = 2
    static let feastDuration: TimeInterval = 1800
    /// How long a favor stays in the picture after it was done, to see it through.
    static let farewell: TimeInterval = 5
}

/// Everything the user can do for the town.
public enum Help: Equatable {
    case add(String), finish(Int), reopen(Int), remove(Int)
    case grant(Int), pass(Int)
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
    /// The one way in for the user's help. nil when it no longer applies: already done, too few materials, no room.
    /// `date` only files it under a day in the journal; the caller has already ticked the town. `delivery` is how long
    /// a screen takes to fly the materials to the lot.
    @discardableResult
    mutating func help(_ help: Help, at date: Date, calendar: Calendar = .current, delivery: (BuildingKind) -> TimeInterval = { _ in 0 }) -> Reply? {
        record(nil, at: date, calendar: calendar) // a new day clears yesterday's finished chores first
        var h = helper ?? Helper(nextFavor: clock.addingTimeInterval(60))
        defer { restock() }
        func open(_ id: Int) -> Int? { h.chores.firstIndex { $0.id == id && $0.done == nil } }

        switch help {
        case .add(let words):
            let title = String(words.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
            guard !title.isEmpty else { return nil }
            h.chores.append(.init(id: h.number(), title: title))
            helper = h
            return Reply(text: "할 일을 적었어요.", materials: 0)

        case .finish(let id):
            guard let i = open(id) else { return nil }
            h.chores[i].done = clock
            helper = h
            let news = earn(Rules.choreReward, thanks: Rules.choreThanks, at: date, calendar: calendar)
            return Reply(text: "할 일을 마쳤어요. 자재가 들어왔어요." + news, materials: Rules.choreReward)

        case .reopen(let id):
            // A slip of the mouse can be taken back while its materials are still there.
            guard let i = h.chores.firstIndex(where: { $0.id == id && $0.done != nil }), materials >= Rules.choreReward else { return nil }
            h.chores[i].done = nil
            h.thanks -= Rules.choreThanks
            helper = h
            stock = materials - Rules.choreReward
            let before = journal?.helped ?? 0
            journal?.helped = max(0, before - 1)
            return Reply(text: "다시 할 일로 돌려놨어요.", materials: -Rules.choreReward)

        case .remove(let id):
            guard h.chores.contains(where: { $0.id == id }) else { return nil }
            h.chores.removeAll { $0.id == id }
            helper = h
            return Reply(text: "목록에서 지웠어요.", materials: 0)

        case .grant(let id):
            guard let wish = h.wishes.first(where: { $0.id == id }), materials >= wish.cost,
                  wish.kind == nil || vacancies > 0 else { return nil }
            h.wishes.removeAll { $0.id == id }
            stock = materials - wish.cost
            var reply = Reply(text: "\(name(of: wish.resident)): 잔치다! 모두 광장으로 모여요.", materials: -wish.cost)
            if let kind = wish.kind {
                order(kind, wish.tier, delivery: delivery(kind))
                reply = Reply(text: "\(name(of: wish.resident)): 고마워요! 바로 지으러 갈게요.", materials: -wish.cost, building: buildings.count - 1)
                buildings[buildings.count - 1].patron = wish.resident
                if kind != .cottage { perKind[kind, default: 0] += 1 }
            } else {
                h.feast = clock
            }
            helper = h
            let news = earn(0, thanks: wish.kind == nil ? Rules.feastThanks : Rules.wishThanks, at: date, calendar: calendar)
            startQueued(at: clock)
            return Reply(text: reply.text + news, materials: reply.materials, building: reply.building)

        case .pass(let id):
            guard h.wishes.contains(where: { $0.id == id }) else { return nil }
            h.wishes.removeAll { $0.id == id }
            helper = h
            return Reply(text: "괜찮아요. 다른 이웃의 부탁을 들어 볼게요.", materials: 0)

        case .tend(let id):
            guard let i = h.favors.firstIndex(where: { $0.id == id && $0.helped == nil }) else { return nil }
            h.favors[i].helped = clock
            h.nextFavor = max(h.nextFavor, clock.addingTimeInterval(600))
            helper = h
            let news = earn(Rules.favorReward, thanks: Rules.favorThanks, at: date, calendar: calendar)
            return Reply(text: h.favors[i].kind.done + news, materials: Rules.favorReward)
        }
    }

    /// Returns what else to tell about it.
    private mutating func earn(_ count: Int, thanks: Int, at date: Date, calendar: Calendar) -> String {
        record(.helped(count), at: date, calendar: calendar)
        let now = clock
        helper!.thanks += thanks
        helper!.lastThanks = now
        // Counted apart, so taking a chore back and finishing it again brings no one twice.
        let due = helper!.thanks / Rules.newcomerThanks, came = helper!.newcomers ?? 0
        guard due > came else { return "" }
        helper!.newcomers = due
        population += due - came
        develop(at: clock)
        startQueued(at: clock)
        return " 소문을 듣고 새 이웃이 이사 왔어요."
    }

    /// Residents keep three wishes up, and now and then something goes wrong outside the town. Called as the clock moves.
    internal mutating func restock() {
        guard built > 0 else { return }
        if helper == nil { helper = Helper(nextFavor: clock.addingTimeInterval(60)) }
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
        // The trades the town has least of come up first.
        var rank: [BuildingKind: Int] = [:]
        for kind in ContentCategory.allCases.map(\.kind) where kind != .cottage && !wished.contains(where: { $0.kind == kind }) {
            rank[kind] = pick(id, 6, kind.rawValue) % 1000
        }
        for building in buildings where building.demolition == nil && building.mergedInto == nil {
            if let score = rank[building.design.kind] { rank[building.design.kind] = score + 1000 }
        }
        let kind = rank.min { ($0.value, $0.key.rawValue) < ($1.value, $1.key.rawValue) }!.key
        return .init(id: id, resident: resident, kind: kind, tier: Tier(rawValue: pick(id, 7) % 3)!)
    }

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
        /// Why it can't be granted right now.
        public let missing: String?
    }
    public let materials: Int
    public let thanks: Int
    public let wishes: [Line]
    public let favors: [Line]
    public let chores: [Helper.Chore]
    /// What the town puts up next, and how much more thanks that takes.
    public let next: (name: String, thanks: Int)?
    public let feasting: Bool

    public static func == (a: Board, b: Board) -> Bool {
        a.materials == b.materials && a.thanks == b.thanks && a.wishes == b.wishes && a.favors == b.favors && a.chores == b.chores && a.feasting == b.feasting
    }
}

public extension TownState {
    var board: Board {
        let h = helper ?? Helper(nextFavor: clock), full = vacancies == 0
        return Board(
            materials: materials, thanks: h.thanks,
            wishes: h.wishes.map { wish in
                let missing = wish.kind != nil && full ? "빈자리가 없어요" : materials < wish.cost ? "자재 \(wish.cost - materials)개 부족" : nil
                return .init(id: wish.id, who: name(of: wish.resident), text: Self.words(wish), cost: wish.cost, missing: missing)
            },
            favors: h.favors.filter { $0.helped == nil }.map { .init(id: $0.id, who: nil, text: $0.kind.request, cost: 0, missing: nil) },
            chores: h.chores.filter { $0.done == nil } + h.chores.filter { $0.done != nil },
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
