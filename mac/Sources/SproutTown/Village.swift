import Foundation
import JavaScriptCore

/// 32-bit premultiplied ARGB pixels (0xAARRGGBB) at logical resolution.
public struct PixelImage {
    public let width: Int
    public let height: Int
    public var pixels: [UInt32]
}

/// What a day at the computer is made of, in the names the rules know it by (JS/village.js).
public enum Habit: String, CaseIterable, Sendable {
    case working, typing, clicking, scrolling, switching, copying, pasting, capturing, resting

    public var title: String {
        switch self {
        case .working: return say("업무 시간")
        case .typing: return say("타자")
        case .clicking: return say("클릭")
        case .scrolling: return say("스크롤")
        case .switching: return say("화면 전환")
        case .copying: return say("복사")
        case .pasting: return say("붙여넣기")
        case .capturing: return say("캡처")
        case .resting: return say("휴식")
        }
    }

    /// Measured in seconds; the others are counted.
    public var isTime: Bool { [.working, .typing, .clicking, .scrolling].contains(self) }
}

/// The corner a town is looked at from, the ground in the middle of the picture, and how many steps closer than the whole.
public struct Camera: Codable, Equatable {
    public var turn = 0, x = 0.0, y = 0.0, near = 0

    public init(turn: Int = 0, x: Double = 0, y: Double = 0, near: Int = 0) {
        (self.turn, self.x, self.y, self.near) = (turn, x, y, near)
    }

    /// The way over the ground that `right` and `down` pixels of the picture are.
    public func ground(right: Double, down: Double) -> (x: Double, y: Double) {
        let a = (right / 2 + down) / 2, b = (down - right / 2) / 2
        return [(a, b), (b, -a), (-a, -b), (-b, a)][turn & 3]
    }
}

/// One town. What makes it grow and what it looks like are both in JS/, so that the browser version runs the same files.
/// It belongs to the thread that made it.
public final class Village {
    public struct News: Decodable, Equatable {
        public let text: String
        /// The building that is finished.
        public let id: Int?
        /// What it was built for.
        public let why: String?
    }

    public struct Status: Decodable, Equatable {
        public struct Site: Decodable, Equatable {
            /// `left` is what is still to be done for it, in words.
            public let id: Int, name: String, part: Double, left: String
        }
        /// Seconds or times of a habit since it last decided on a building, and what it takes to decide on the next.
        public struct Progress: Decodable, Equatable {
            public let now: Double, need: Double
        }
        public struct Today: Decodable, Equatable {
            public let away: Double, built: Int, ripe: Double
            private let habits: [String: Double]
            public func amount(of habit: Habit) -> Double { habits[habit.rawValue] ?? 0 }
        }
        public let done: Int, homes: Int, big: Int, people: Int, rings: Int, undo: Int
        /// Coins to spend, and those still lying on finished buildings.
        public let purse: Int, coins: Int
        /// What is going up now, the one begun first in front.
        public let sites: [Site]
        /// The next house as things are; empty before anything was done.
        public let next: String
        public let today: Today
        private let progress: [String: Progress]
        public func progress(of habit: Habit) -> Progress { progress[habit.rawValue]! }
    }

    /// A finished building, for the page that lists them.
    public struct Built: Decodable, Equatable, Identifiable {
        public let id: Int, name: String
        /// As `Village.day` counts; nil for one from before the days were kept.
        public let day: Int?
        /// Why it was built and what went into it.
        public let story: String
    }

    public struct Building: Decodable, Equatable {
        public let id: Int, name: String
        /// 랜드마크, 호수 and so on; empty for a house.
        public let sort: String
        /// The square never changes.
        public let fixed: Bool
        /// Coins lying on it.
        public let coins: Int
        /// From the shop: it goes back into store instead of being torn down.
        public let bought: Bool
        public let building: Bool
        /// Why it was built and what went into it.
        public let story: String
        /// Its middle on the ground.
        public let x: Double, y: Double
    }

    /// Ground for a building somebody is moving, or for one from the store.
    public struct Spot: Decodable, Equatable {
        public let id: Int?, form: String?
        public let X: Int, Y: Int, W: Int, D: Int, k: Int
        public let free: Bool
        /// What would make way for it there, and that in words.
        public let falls: [Int], note: String
        /// Its middle on the ground.
        public var middle: (x: Double, y: Double) { (Double(X) + Double(W) / 2, Double(Y) + Double(D) / 2) }
    }

    /// Something only the shop has, one of each for a town.
    public struct Ware: Decodable, Equatable, Identifiable {
        /// `shelf` is the part of the shop it lies in.
        public let form: String, shelf: String, name: String, tale: String, price: Int
        /// It stands in the town; it was paid for once, and is in store while it stands nowhere.
        public let here: Bool, owned: Bool
        public var stored: Bool { owned && !here }
        /// Coins still missing.
        public let short: Int
        public var id: String { form }
    }

    /// Another look for a building, and a picture of it.
    public struct Offer: Identifiable {
        public let id = UUID()
        public let name: String, picture: PixelImage
        fileprivate let design: JSValue
    }

    public struct Landing: Decodable, Equatable {
        /// To name the capture by when its text has been read.
        public let shot: Int
        /// The building going up now.
        public let id: Int
        /// Whether that one takes its looks from the capture, or the next.
        public let now: Bool
        public let name: String
    }

    /// Every script, in the order they need each other. web/build.mjs reads this list too.
    static let scripts = ["words", "pixelgen", "house", "folk", "weather", "places", "places1", "places2", "places3", "places4", "places5", "places6", "places7", "quarters", "shop", "shopwords", "village", "view"]

    let context = JSContext()!
    private let sprout: JSValue
    private var core: JSValue!
    private let palette: [UInt32]
    private var failure: String?

    private init() {
        for name in Self.scripts {
            let url = Bundle.module.url(forResource: name, withExtension: "js", subdirectory: "JS")!
            context.evaluateScript(try! String(contentsOf: url), withSourceURL: url)
        }
        sprout = context.objectForKeyedSubscript("Sprout")
        palette = (sprout.invokeMethod("palette", withArguments: []).toArray() as! [[Int]]).map {
            0xFF00_0000 | UInt32($0[0]) << 16 | UInt32($0[1]) << 8 | UInt32($0[2])
        }
        context.exceptionHandler = { [weak self] _, error in
            self?.failure = error?.toString() ?? "unknown error"
            NSLog("Sprout town: \(self?.failure ?? "")")
        }
        speak()
    }

    /// A new town. Its key makes it unlike any other; `old` is the town its owner had before.
    public convenience init(key: Data, old: OldTown? = nil) {
        self.init()
        let hex = key.map { String(format: "%02x", $0) }.joined()
        core = sprout.invokeMethod("open", withArguments: [NSNull(), ["key": hex, "was": old?.text ?? NSNull()] as [String: Any]])
    }

    /// The town `save` holds, or nil when that is not one.
    public convenience init?(save: Data) {
        self.init()
        guard let text = String(data: save, encoding: .utf8) else { return nil }
        core = sprout.invokeMethod("open", withArguments: [text])
        guard failure == nil, core.isObject else { return nil }
    }

    /// nil when there is no town to continue. A file that exists but can't be read is first moved aside
    /// (`<name>.unreadable-<timestamp>`), so the fresh town saved in its place never overwrites it.
    public static func load(from url: URL) -> Village? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        if let data = try? Data(contentsOf: url), let town = Village(save: data) { return town }
        try? FileManager.default.moveItem(at: url, to: url.appendingPathExtension("unreadable-\(Int(Date().timeIntervalSince1970))"))
        return nil
    }

    /// Names and stories in the language that is chosen now.
    public func speak() { context.objectForKeyedSubscript("Words").invokeMethod("speak", withArguments: [Language.current.rawValue]) }

    public var save: Data { Data(core.invokeMethod("save", withArguments: []).toString().utf8) }

    public func save(to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try save.write(to: url, options: .atomic)
    }

    public static func randomKey() -> Data {
        var rng = SystemRandomNumberGenerator()
        return Data((0..<16).map { _ in UInt8.random(in: 0...255, using: &rng) })
    }

    /// The example town and the pictures of it always start from this.
    public static let exampleKey = Data("sprout-demo-key!".utf8)

    /// Decides the weather, which each town has of its own.
    var skySeed: UInt64 { UInt64(core.objectForKeyedSubscript("key").toString().prefix(16), radix: 16) ?? 0 }

    // MARK: growing

    /// Days since 1970-01-01 in the calendar's local time zone.
    public static func day(_ date: Date, calendar: Calendar = .current) -> Int {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(identifier: "UTC")!
        let local = utc.date(from: calendar.dateComponents([.year, .month, .day], from: date))!
        return Int((local.timeIntervalSince1970 / 86400).rounded(.down))
    }

    public func status(at date: Date) -> Status { ask("state", Self.day(date))! }

    /// What was done since the last time, seconds or times by habit. `idle` is how long ago the last touch was.
    public func record(_ habits: [Habit: Double], away: TimeInterval = 0, idle: TimeInterval = 0, at now: Date) -> [News] {
        ask("record", ["habits": Dictionary(uniqueKeysWithValues: habits.map { ($0.key.rawValue, $0.value) }), "away": away, "idle": idle,
                       "now": now.timeIntervalSince1970, "day": Self.day(now)] as [String: Any]) ?? []
    }

    /// A made-up ordinary day, for towns that are only for show.
    @discardableResult
    public func example() -> [News] { ask("example") ?? [] }

    /// The first house of a new town is a present.
    @discardableResult
    public func gift() -> [News] { ask("gift") ?? [] }

    public func capture(_ plan: CaptureFeatures.Blueprint) -> Landing? { ask("capture", plan.input) }

    /// The capture's text has been read, which may give its house other looks as long as it is not finished.
    public func settle(shot: Int, as plan: CaptureFeatures.Blueprint) -> Bool { ask("settle", shot, plan.input) ?? false }

    /// What a town sees more of where somebody does much of this.
    public func leads(_ habit: Habit) -> String {
        context.objectForKeyedSubscript("Village").invokeMethod("leads", withArguments: [habit.rawValue]).toString()
    }

    // MARK: editing

    public func building(_ id: Int) -> Building? { ask("select", id) }

    /// Every finished building, the latest first.
    public func history() -> [Built] { ask("history") ?? [] }

    public func offers(for id: Int, turn: Int = 0) -> [Offer] {
        guard let list = core.invokeMethod("offers", withArguments: [id]), list.isArray else { return [] }
        return (0..<Int(list.forProperty("length").toInt32())).compactMap { i in
            guard let offer = list.atIndex(i), let design = offer.forProperty("design"), let picture = sample(of: design, turn: turn) else { return nil }
            return Offer(name: offer.forProperty("name").toString(), picture: picture, design: design)
        }
    }

    /// A building by itself, on a lawn.
    public func sample(_ id: Int, turn: Int = 0) -> PixelImage? {
        guard let it = core.forProperty("town").forProperty("items").invokeMethod("get", withArguments: [id]), it.isObject else { return nil }
        return sample(of: it.forProperty("design"), turn: turn)
    }

    private func sample(of design: JSValue, turn: Int) -> PixelImage? {
        guard let sample = sprout.invokeMethod("sample", withArguments: [design, turn]), sample.isObject else { return nil }
        return frame(sample.forProperty("pixels"), Int(sample.forProperty("w").toInt32()), Int(sample.forProperty("h").toInt32())).image
    }

    public func reshape(_ id: Int, as offer: Offer) -> Bool { ask("reshape", id, offer.design) ?? false }
    /// The ground nearest to where the middle of a building would be.
    public func spot(for id: Int, x: Double, y: Double) -> Spot? { ask("spot", id, x, y) }
    public func move(_ id: Int, to spot: Spot) -> Bool { ask("move", id, ["X": spot.X, "Y": spot.Y, "k": spot.k]) ?? false }
    public func turn(_ id: Int) -> Bool { ask("turn", id) ?? false }
    public func remove(_ id: Int) -> Bool { ask("remove", id) ?? false }
    /// Takes the last change back.
    public func undo() -> Bool { core.invokeMethod("undo", withArguments: []).toBool() }

    // MARK: coins and the shop

    /// Takes the coins lying on a building, or on all of them. Returns how many there were.
    public func collect(_ id: Int? = nil) -> Int { (id.map { ask("collect", $0) } ?? ask("collect")) ?? 0 }

    public func shop() -> [Ware] { ask("shop") ?? [] }

    /// Pays for one and puts it in store.
    public func buy(_ ware: Ware) -> Bool { ask("buy", ware.form) ?? false }
    /// The ground for one in store, turned by `k` quarters, that is nearest to there.
    public func spot(for ware: Ware, x: Double, y: Double, k: Int) -> Spot? { ask("spot", ware.form, x, y, k) }
    /// Puts up one from the store, on top of whatever is there. Returns its number, or nil when it can't be.
    public func place(_ ware: Ware, at spot: Spot) -> Int? { ask("place", ware.form, ["X": spot.X, "Y": spot.Y, "k": spot.k]).flatMap { $0 == 0 ? nil : $0 } }

    public func sample(_ ware: Ware, turn: Int = 0) -> PixelImage? { sample(of: core.invokeMethod("design", withArguments: [ware.form]), turn: turn) }

    // MARK: the way over to JavaScript

    private func ask<T: Decodable>(_ name: String, _ arguments: Any...) -> T? {
        guard let answer = core.invokeMethod(name, withArguments: arguments), !answer.isUndefined,
              let json = context.objectForKeyedSubscript("JSON").invokeMethod("stringify", withArguments: [answer])?.toString() else { return nil }
        // A bare true or number is JSON too, but only inside something for JSONDecoder on macOS 13.
        return try? JSONDecoder().decode([T?].self, from: Data("[\(json)]".utf8)).first ?? nil
    }

    public func picture() -> TownPicture { TownPicture(self, sprout.invokeMethod("View", withArguments: [core!])) }

    /// The picture for a screen of `width` by `height` pixels: how many of them one pixel of the town takes, and its size.
    public func fit(_ camera: Camera, width: Int, height: Int) -> (scale: Int, width: Int, height: Int, near: Int) {
        let fit = sprout.invokeMethod("fit", withArguments: [core!, camera.turn & 3, width, height, camera.near])!
        let value = { (key: String) in Int(fit.forProperty(key).toInt32()) }
        return (value("scale"), value("w"), value("h"), value("near"))
    }

    fileprivate func frame(_ buffer: JSValue, _ width: Int, _ height: Int) -> TownPicture.Frame {
        let ctx = context.jsGlobalContextRef
        precondition(JSObjectGetTypedArrayLength(ctx, buffer.jsValueRef, nil) == width * height)
        let bytes = JSObjectGetTypedArrayBytesPtr(ctx, buffer.jsValueRef, nil)!.assumingMemoryBound(to: UInt8.self)
        return TownPicture.Frame(width: width, height: height, buffer: buffer, bytes: bytes, palette: palette)
    }
}

/// A town as one screen sees it.
public final class TownPicture {
    public let town: Village
    private let view: JSValue
    private var ripe = (at: Date.distantPast, share: 0.0)

    fileprivate init(_ town: Village, _ view: JSValue) { (self.town, self.view) = (town, view) }

    /// One frame in the town's own colours, a byte a pixel. It is good until the next one is drawn.
    public struct Frame {
        public let width: Int, height: Int
        fileprivate let buffer: JSValue, bytes: UnsafePointer<UInt8>, palette: [UInt32]

        public var pixels: [UInt32] {
            var shown: [UInt8] = []
            return [UInt32](unsafeUninitializedCapacity: width * height) { out, filled in
                write(into: out.baseAddress!, stride: width, over: &shown)
                filled = width * height
            }
        }
        public var image: PixelImage { PixelImage(width: width, height: height, pixels: pixels) }

        /// Writes the frame into memory with `stride` pixels a row. `shown` is the frame that was written there before, empty
        /// for none: most of a town stands still, so only what differs from it is written.
        public func write(into out: UnsafeMutablePointer<UInt32>, stride: Int, over shown: inout [UInt8]) {
            let fresh = shown.count != width * height
            if fresh { shown = Array(UnsafeBufferPointer(start: bytes, count: width * height)) }
            // Every pixel of every frame passes here, so without a bounds check each. The palette covers all 256 values.
            shown.withUnsafeMutableBufferPointer { shown in palette.withUnsafeBufferPointer { colors in
                for y in 0..<height {
                    for x in Swift.stride(from: 0, to: width, by: 64) {
                        let run = min(64, width - x), new = bytes + y * width + x, old = shown.baseAddress! + y * width + x
                        guard fresh || memcmp(old, new, run) != 0 else { continue }
                        memcpy(old, new, run)
                        let to = out + y * stride + x
                        for i in 0..<run { to[i] = colors.baseAddress![Int(new[i])] }
                    }
                }
            } }
        }
    }

    /// The user left or came back. People and lights follow little by little, also while nothing is drawn.
    public func rest(_ resting: Bool, at now: Date) { view.invokeMethod("rest", withArguments: [resting, now.timeIntervalSince1970]) }

    /// Parts of the picture are still to be drawn, or a building goes up in it.
    public var baking: Bool { view.forProperty("baking").toBool() }
    public var rising: Bool { view.forProperty("rising").toBool() }
    /// The user is away and everybody has gone in.
    public var asleep: Bool { view.forProperty("asleep").toBool() }

    /// What is still to be done for a building going up, to be written above this pixel, the middle of its gauge.
    public struct Sign: Equatable {
        public let x, y: Int, text: String
    }

    public var signs: [Sign] {
        (view.forProperty("signs").toArray() as? [[String: Any]] ?? []).compactMap {
            guard let x = $0["x"] as? Int, let y = $0["y"] as? Int, let text = $0["text"] as? String, !text.isEmpty else { return nil }
            return Sign(x: x, y: y, text: text)
        }
    }

    /// Dusk from 18:00 to 06:00 local time: windows and lamps light up.
    public static func isDusk(_ date: Date, calendar: Calendar = .current) -> Bool {
        let hour = calendar.component(.hour, from: date)
        return hour >= 18 || hour < 6
    }

    /// `selected` is outlined and `plan` marks ground on it. With a `budget` in seconds a new picture fills in over several
    /// frames, so that nothing waits for it; without one it is whole at once. `signs` is how many pixels a point of text takes,
    /// for gauges over what is going up.
    public func frame(_ camera: Camera, width: Int, height: Int, at now: Date, dusk: Bool, reduceMotion: Bool = false, resting: Bool = false,
                      climate: Climate? = nil, selected: Int? = nil, plan: Village.Spot? = nil, signs: Double = 0, budget: TimeInterval? = nil) -> Frame {
        // Fields ripen over a day; every five seconds is plenty.
        if abs(now.timeIntervalSince(ripe.at)) > 5 { ripe = (now, town.status(at: now).today.ripe) }
        let input: [String: Any] = [
            "w": width, "h": height, "cam": ["q": camera.turn & 3, "x": camera.x, "y": camera.y], "now": now.timeIntervalSince1970,
            "dusk": dusk, "reduce": reduceMotion, "resting": resting, "busy": !resting, "climate": climate?.input ?? NSNull(),
            "ripe": ripe.share, "select": selected ?? 0, "signs": signs, "budget": (budget ?? 0) * 1000,
            "plan": plan.map { ["id": $0.id ?? 0, "form": $0.form ?? "", "X": $0.X, "Y": $0.Y, "W": $0.W, "D": $0.D, "k": $0.k, "free": $0.free, "falls": $0.falls] as Any } ?? NSNull(),
        ]
        return town.frame(view.invokeMethod("frame", withArguments: [input]), width, height)
    }

    /// What stands at a pixel of the last frame, or on that ground.
    public func building(x: Int, y: Int) -> Int? {
        let id = Int(view.invokeMethod("pick", withArguments: [x, y]).toInt32())
        return id == 0 ? nil : id
    }

    /// Where something for a building should land, in front of its door; nil when that is out of sight.
    public func landing(_ id: Int) -> (x: Int, y: Int)? {
        guard let point = view.invokeMethod("landing", withArguments: [id]).toArray() as? [Int], point.count == 2 else { return nil }
        return (point[0], point[1])
    }
}

/// A town saved before the quarters, whose houses move to a new one. Its file stays as it was.
public struct OldTown {
    public let key: Data
    let text: String

    public init?(at url: URL) {
        struct Owner: Decodable { let key: Data }
        guard let data = try? Data(contentsOf: url), let owner = try? JSONDecoder().decode(Owner.self, from: data), owner.key.count == 16 else { return nil }
        (key, text) = (owner.key, String(decoding: data, as: UTF8.self))
    }
}

extension Look {
    var input: Any {
        ["wall": wall, "wall2": wall2 ?? wall, "roof": roof, "door": door, "tag": tag?.rawValue ?? "", "ornaments": (ornaments ?? []).map(\.rawValue)] as [String: Any]
    }
}

extension CaptureFeatures.Blueprint {
    var input: Any { ["kind": kind.rawValue, "size": tier.label, "look": look.input] as [String: Any] }
}
