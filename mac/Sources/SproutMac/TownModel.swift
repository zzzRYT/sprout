import AppKit
import SproutTown

/// Holds one saved town. Every screen that shows it shares it.
@MainActor
final class TownModel: ObservableObject {
    private(set) var village: Village
    @Published private(set) var status: Village.Status
    @Published private(set) var latestNews: String?
    @Published var resting = false
    @Published var scenery = Scenery(season: .off)
    @Published var journalOpen = false { didSet { journalToggled?(journalOpen) } }
    var journalToggled: ((Bool) -> Void)?
    /// Shows the page of everything that was built; nil for a town without one.
    var openHistory: (() -> Void)?
    /// Whether today's activity reaches this town, and whether what the hands do is part of it.
    @Published var tracked = false
    @Published var tracksHands = false
    var notify: ((String) -> Void)?

    private let url: URL
    private let make: () -> Village
    private var day: Int

    init(url: URL, make: @escaping () -> Village) {
        self.url = url
        self.make = make
        village = Village.load(from: url) ?? make()
        day = Village.day(Date())
        status = village.status(at: Date())
        save()
    }

    /// What was done since the last time, seconds or times by habit.
    func record(_ habits: [Habit: Double], away: TimeInterval = 0, idle: TimeInterval = 0, at now: Date = Date()) {
        announce(village.record(habits, away: away, idle: idle, at: now), at: now)
    }

    /// A new day starts its own tally.
    func tick(_ now: Date) {
        let today = Village.day(now)
        guard today != day else { return }
        day = today
        status = village.status(at: now)
    }

    /// The first house, a present.
    func gift() { announce(village.gift(), at: Date(), quietly: true) }

    /// A made-up day for the example town.
    func example() { announce(village.example(), at: Date()) }

    /// Only the derived features of a capture arrive here.
    func capture(_ shot: CaptureFeatures) -> Village.Landing? {
        let landing = village.capture(CaptureFeatures.blend(shot))
        changed()
        return landing
    }

    /// The text of a capture has been read. Returns whether its house changed with that.
    func settle(shot serial: Int, as shot: CaptureFeatures) -> Bool {
        guard village.settle(shot: serial, as: CaptureFeatures.blend(shot)) else { return false }
        changed()
        return true
    }

    /// One change made by hand; false when it could not be made.
    func edit(_ change: (Village) -> Bool) -> Bool {
        guard change(village) else { return false }
        changed()
        return true
    }

    /// Takes the coins of a building, or all there are.
    func collect(_ id: Int?) -> Int {
        let got = village.collect(id)
        if got > 0 { changed() }
        return got
    }

    /// Everything that is shown in words, again in the language that is chosen now.
    func speak() {
        village.speak()
        latestNews = nil
        status = village.status(at: Date())
    }

    func reset() {
        village = make()
        latestNews = nil
        changed()
    }

    private func announce(_ news: [Village.News], at now: Date, quietly: Bool = false) {
        changed(at: now)
        guard !news.isEmpty, !quietly else { return }
        // After a long gap there may be several; the last says enough.
        latestNews = news.count > 2 ? say("그동안 건물 {0}채가 지어졌어요", news.filter { $0.id != nil }.count) : news.map(\.text).joined(separator: " · ")
        if news.count == 1, let why = news[0].why, !why.isEmpty { latestNews? += " \(why)" }
        latestNews.map { notify?($0) }
    }

    private func changed(at now: Date = Date()) {
        status = village.status(at: now)
        save()
    }

    private func save() {
        do { try village.save(to: url) } catch { NSLog("Sprout: could not save town: \(error)") }
    }

    var summary: String {
        let sites = status.sites.map { "\($0.name) \(Int($0.part * 100))% \($0.left)" }.joined(separator: say(", "))
        return ([say("건물 {0}채", status.homes + status.big), say("주민 {0}명", status.people)] + (sites.isEmpty ? [] : [say("짓는 중 {0}", sites)])).joined(separator: " · ")
    }
}

/// What one screen shows of a town, and what is being changed there. Its picture and its panels all follow this.
@MainActor
final class TownScreen: ObservableObject {
    let town: TownModel
    @Published private(set) var camera: Camera
    /// Set while buildings can be changed; called when the user is done.
    @Published private(set) var exit: (() -> Void)?
    @Published private(set) var selected: Village.Building?
    @Published private(set) var offers: [Village.Offer] = []
    @Published private(set) var message: String?
    @Published private(set) var shopping = false
    /// Where what was bought waits until it is put up somewhere. Shelves go by their Korean names and are shown by `say`.
    static let store = "보관함"
    @Published private(set) var shelf = "이야기"
    /// What a spot is being looked for, from the store.
    @Published private(set) var placing: Village.Ware?
    /// What the open shelf of the shop has, drawn when somebody looks at it.
    private(set) var pictures: [String: CGImage] = [:]
    /// Where the chosen building would stand if it were let go now.
    @Published private(set) var plan: Village.Spot?
    /// When the picture was last moved by hand.
    private(set) var touched = Date.distantPast
    private let memory: String?

    /// `memory` is the name the view is remembered by between launches.
    init(town: TownModel, memory: String? = nil) {
        self.town = town
        self.memory = memory.map { "camera." + $0 }
        camera = self.memory.flatMap { UserDefaults.standard.data(forKey: $0) }.flatMap { try? JSONDecoder().decode(Camera.self, from: $0) } ?? Camera()
    }

    var editing: Bool { exit != nil }

    // MARK: looking around

    func look(_ change: (inout Camera) -> Void) {
        var next = camera
        change(&next)
        // The land ends somewhere.
        next.x = min(900, max(-900, next.x))
        next.y = min(900, max(-900, next.y))
        touched = Date()
        guard next != camera else { return }
        camera = next
        if let memory { UserDefaults.standard.set(try? JSONEncoder().encode(next), forKey: memory) }
    }

    /// Moves the ground by this many pixels of the picture.
    func pan(right: Double, down: Double) {
        look {
            let step = $0.ground(right: right, down: down)
            $0.x -= step.x
            $0.y -= step.y
        }
    }

    func turn(by quarters: Int) { look { $0.turn = ($0.turn + quarters) & 3 } }
    func wholeTown() { look { $0 = Camera(turn: $0.turn) } }

    // MARK: changing the town

    func edit(until exit: (() -> Void)?) {
        self.exit = exit
        shopping = false
        select(nil)
    }

    /// A click on the town: coins are picked up before anything is chosen.
    func tap(_ building: Village.Building?) {
        if let building, building.coins > 0 { collect(building.id) } else { select(building?.id) }
    }

    /// The coins of one building, or of all.
    func collect(_ id: Int? = nil) {
        let got = town.collect(id)
        if got > 0 { message = say("금화 {0}닢을 받았어요.", got) }
    }

    func shop(_ open: Bool, shelf: String? = nil) {
        select(nil)
        self.shelf = shelf ?? self.shelf
        if open {
            for ware in wares() { pictures[ware.form] = town.village.sample(ware, turn: camera.turn).flatMap(TownView.cgImage) }
        }
        shopping = open
    }

    /// What lies on the shelf that is being looked at.
    func wares() -> [Village.Ware] { town.village.shop().filter { shelf == Self.store ? $0.stored : $0.shelf == shelf } }

    func buy(_ ware: Village.Ware) {
        guard town.edit({ $0.buy(ware) }) else { return }
        message = say("{0}: 보관함에 넣었어요. 「놓기」를 누르면 자리를 고를 수 있어요.", ware.name)
    }

    /// Begins to look for a spot, with its front to whoever looks.
    func place(_ ware: Village.Ware) {
        select(nil)
        shopping = false
        placing = ware
        plan = town.village.spot(for: ware, x: camera.x, y: camera.y, k: (4 - camera.turn) & 3)
    }

    /// It would stand with its middle here.
    func aim(x: Double, y: Double) {
        guard let placing, let plan else { return }
        self.plan = town.village.spot(for: placing, x: x, y: y, k: plan.k)
    }

    /// Puts it up on the spot that is shown.
    func put() {
        guard let placing, let plan else { return }
        var id: Int?
        guard town.edit({ id = $0.place(placing, at: plan); return id != nil }) else { return }
        select(id)
        message = say("{0} 공사를 시작했어요. 끌어서 옮길 수 있어요.", placing.name) + (plan.falls.isEmpty ? "" : " " + say("되돌리기를 누르면 무너진 건물도 돌아와요."))
    }

    func select(_ id: Int?) {
        placing = nil
        plan = nil
        message = nil
        selected = id.flatMap(town.village.building)
        if selected != nil { shopping = false }
        moreOffers()
    }

    func moreOffers() {
        offers = selected.map { town.village.offers(for: $0.id, turn: camera.turn) } ?? []
    }

    func reshape(_ offer: Village.Offer) {
        change(say("그 모습은 이 땅에 맞지 않아요.")) { $1.reshape($0, as: offer) }
    }

    func turnBuilding() {
        if let placing, let plan { return self.plan = town.village.spot(for: placing, x: plan.middle.x, y: plan.middle.y, k: (plan.k + 1) & 3) }
        change(say("여기서는 돌릴 자리가 없어요. 넓은 곳으로 옮긴 뒤 돌려 보세요.")) { $1.turn($0) }
    }

    func remove() {
        guard let selected, town.edit({ $0.remove(selected.id) }) else { return message = say("짓고 있는 건물은 허물 수 없어요.") }
        select(nil)
        message = selected.bought ? say("{0}: 보관함에 넣었어요. 언제든 다시 놓을 수 있어요.", selected.name) : say("{0} 자리를 비웠어요. 되돌리기로 다시 세울 수 있어요.", selected.name)
    }

    func undo() {
        guard town.edit({ $0.undo() }) else { return message = say("그 자리에 다른 건물이 있어서 되돌릴 수 없어요.") }
        select(nil)
    }

    /// The chosen building follows the hand: its middle would be here.
    func carry(x: Double, y: Double) {
        guard let selected, !selected.fixed else { return }
        plan = town.village.spot(for: selected.id, x: x, y: y)
    }

    func drop() {
        guard let plan else { return }
        self.plan = nil
        guard plan.free else { return message = plan.note }
        change(say("그 자리에는 놓을 수 없어요.")) { $1.move($0, to: plan) }
    }

    private func change(_ failure: String, _ make: (Int, Village) -> Bool) {
        guard let id = selected?.id else { return }
        let done = town.edit { make(id, $0) }
        selected = town.village.building(id)
        message = done ? nil : failure
    }
}
