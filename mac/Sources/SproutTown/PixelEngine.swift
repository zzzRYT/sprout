import Foundation
import JavaScriptCore

/// 32-bit premultiplied ARGB pixels (0xAARRGGBB) at logical resolution.
public struct PixelImage {
    public let width: Int
    public let height: Int
    public var pixels: [UInt32]
}

/// One run of materials from the Trash to a lot. In memory only: after a relaunch the saved start times carry on.
public struct Delivery {
    public let start: Date
    public let count: Int
    /// Index of the building the materials land at; nil lands them on the plaza.
    public let target: Int?

    public init(start: Date, count: Int, target: Int?) {
        self.start = start
        self.count = count
        self.target = target
    }
}

public extension TownState {
    /// One real, short build for a new town. Bypass the cleanup ledger entirely.
    mutating func startFirstCottage(at now: Date, flyingWith engine: PixelEngine) -> Delivery? {
        guard buildings.isEmpty else { return nil }
        advance(to: now)
        let delivery = Delivery(start: clock, count: 3, target: 0)
        order(.cottage, .s, delivery: engine.handoff(.cottage, count: delivery.count), starter: true)
        startQueued(at: clock)
        return delivery
    }

    /// One incoming parcel per credited item. A cottage and a shop can
    /// share the same threshold-crossing item without a second launch.
    mutating func accept(_ items: [Item], at now: Date, flyingWith engine: PixelEngine) -> (credited: Int, delivery: Delivery?) {
        let index = buildings.count
        let n = credit(items, at: now, delivery: 0, calendar: .current, firstArrival: engine.arrival)
        return (n, n == 0 ? nil : Delivery(start: now, count: n, target: index < buildings.count ? index : nil))
    }
}

/// Runs the pixel generator from the art study (JS/) in JavaScriptCore. The town is composed for a 512×320 canvas;
/// the host scales frames by an integer factor with nearest-neighbour sampling.
public final class PixelEngine {
    public static let width = 512
    public static let height = 320

    private let engine: JSValue
    private var lastLedger: [Building]?
    var arrival: TimeInterval { engine.invokeMethod("arrival", withArguments: []).toDouble() }
    private let palette: [UInt32]

    public init() {
        let context = JSContext()!
        context.exceptionHandler = { _, error in NSLog("Sprout engine: \(error?.toString() ?? "unknown error")") }
        for name in ["pixelgen", "scenes", "life", "flight", "collapse", "engine"] {
            let url = Bundle.module.url(forResource: name, withExtension: "js", subdirectory: "JS")!
            context.evaluateScript(try! String(contentsOf: url), withSourceURL: url)
        }
        engine = context.objectForKeyedSubscript("SproutEngine")
        palette = (engine.invokeMethod("palette", withArguments: []).toArray() as! [[Int]]).map {
            0xFF00_0000 | UInt32($0[0]) << 16 | UInt32($0[1]) << 8 | UInt32($0[2])
        }
    }

    /// Largest integer scale that fits the 512×320 town, and the logical canvas that covers the whole display.
    public static func fit(physicalWidth pw: Int, physicalHeight ph: Int) -> (scale: Int, width: Int, height: Int) {
        let scale = max(1, min(pw / width, ph / height))
        return (scale, (pw + scale - 1) / scale, (ph + scale - 1) / scale)
    }

    /// Dusk from 18:00 to 06:00 local time: windows and lamps light up.
    public static func isDusk(_ date: Date, calendar: Calendar = .current) -> Bool {
        let hour = calendar.component(.hour, from: date)
        return hour >= 18 || hour < 6
    }

    /// Seconds from the start of a delivery until construction may begin (the last bundle lands, then 0.26 s).
    public func handoff(_ kind: BuildingKind?, count: Int) -> TimeInterval {
        engine.invokeMethod("handoff", withArguments: [kind?.art ?? "cottage", count]).toDouble()
    }

    /// Street line of each lot, nearest street = 0, and where that line lies: block (i, j) and its street offset S.
    func lines(_ town: TownState) -> [(line: Int, block: [Int], street: Int)] {
        let list = town.buildings.filter { ($0.generation ?? 0) == 0 }.map {
            ["kind": $0.design.kind.art, "size": $0.design.size, "seed": $0.design.seed]
        }
        return (engine.invokeMethod("place", withArguments: [list]).toArray() as! [[String: Any]]).map {
            let n = $0["line"] as! Int, line = engine.invokeMethod("line", withArguments: [n]).toDictionary()!
            return (n, [line["i"] as! Int, line["j"] as! Int], line["S"] as! Int)
        }
    }

    /// A free-running, synthetic demonstration, independent of the saved construction clock.
    public func constructionPreview(seconds: TimeInterval, width: Int, height: Int) -> PixelImage {
        pixels(engine.invokeMethod("squareFrame", withArguments: [seconds, width, height]), width, height)
    }

    /// The renderer retains the frontmost owner of each pixel in the last frame.
    public func buildingSerial(x: Int, y: Int) -> Int? {
        let serial = Int(engine.invokeMethod("pick", withArguments: [x, y]).toInt32())
        return serial > 0 ? serial : nil
    }

    public func frame(_ town: TownState, deliveries: [Delivery] = [], at now: Date, width: Int, height: Int,
                      dusk: Bool, reduceMotion: Bool, highlight: Int? = nil, replay: (start: Date, speed: Double)? = nil) -> PixelImage {
        let t = replay == nil ? max(now, town.clock) : now
        var input: [String: Any] = [
            "W": width, "H": height, "time": dusk ? "dusk" : "day", "now": t.timeIntervalSince1970, "reduce": reduceMotion,
            "replay": replay.map { ["start": $0.start.timeIntervalSince1970, "speed": $0.speed] } ?? NSNull(),
            "townSeed": town.key.prefix(4).reduce(0) { $0 << 8 | Int($1) } % 100_000,
            "population": town.population, "highlight": highlight ?? 0,
            "collapseDuration": Rules.collapseDuration,
            "flights": deliveries.filter { run in
                run.target.map { town.buildings[$0].isStarter == true } ?? false
            }.map { run -> [String: Any] in
                ["start": run.start.timeIntervalSince1970, "count": run.count,
                 "target": run.target.map { town.buildings[$0].lot } ?? -1,
                 "kind": run.target.map { town.buildings[$0].design.kind.art } ?? "cottage"]
            },
        ]
        // Streets rarely change. Keep their immutable descriptions in the JS
        // context across display callbacks instead of encoding every house at 60 Hz.
        if lastLedger != town.buildings {
            lastLedger = town.buildings
            input["buildings"] = town.buildings.map { b -> [String: Any] in
                ["kind": b.design.kind.art, "size": b.design.size, "seed": b.design.seed, "worker": b.worker ?? -1,
                 "starterDuration": b.isStarter == true ? b.duration : 0,
                 "through": b.street?.through ?? 0, "frozen": b.street?.time.timeIntervalSince1970 ?? 0,
                 "supplied": b.supplied == true, "ordered": b.ordered.timeIntervalSince1970,
                 "business": b.design.kind.rawValue,
                 "lot": b.lot, "serial": b.serial, "selectable": b.canDemolish,
                 "demolition": b.demolition.map { $0.timeIntervalSince1970 } ?? NSNull(),
                 "start": b.start.map { $0.timeIntervalSince1970 } ?? NSNull()]
            }
        }
        if let parcels = town.parcels {
            input["stock"] = [
                "total": town.accepted, "hold": TownState.hold, "transfer": TownState.transfer,
                "shops": BuildingKind.allCases.filter { town.perKind[$0] != nil }.map {
                    ["id": $0.rawValue, "art": $0.art, "total": town.perKind[$0]!] as [String: Any]
                },
                "incoming": parcels.map {
                    ["number": $0.number, "kind": $0.kind?.rawValue ?? "", "land": $0.arrival.timeIntervalSince1970] as [String: Any]
                }
            ] as [String: Any]
        }
        let json = String(data: try! JSONSerialization.data(withJSONObject: input), encoding: .utf8)!
        return pixels(engine.invokeMethod("frame", withArguments: [json]), width, height)
    }

    /// Render a completed building by itself, without occluders, moving
    /// sprites, or shadows cast by other buildings. Uses the last frame's pieces.
    func isolatedSprite(serial: Int) -> PixelImage {
        pixels(engine.invokeMethod("sprite", withArguments: [serial]), 160, 192)
    }

    private func pixels(_ buffer: JSValue, _ width: Int, _ height: Int) -> PixelImage {
        let ctx = buffer.context.jsGlobalContextRef
        let count = width * height
        precondition(JSObjectGetTypedArrayLength(ctx, buffer.jsValueRef, nil) == count)
        let bytes = JSObjectGetTypedArrayBytesPtr(ctx, buffer.jsValueRef, nil)!.assumingMemoryBound(to: UInt8.self)
        return PixelImage(width: width, height: height, pixels: (0..<count).map { palette[Int(bytes[$0])] })
    }
}
