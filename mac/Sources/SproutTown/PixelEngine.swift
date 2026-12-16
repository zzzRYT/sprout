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
    /// Credits a cleanup whose materials fly from the Trash to the first building it orders (else the newest one
    /// still being built); buildings it orders start only once the materials have landed.
    mutating func accept(_ items: [Item], at now: Date, flyingWith engine: PixelEngine) -> (credited: Int, delivery: Delivery?) {
        var probe = self
        let n = probe.accept(items, at: now)
        guard n > 0 else {
            self = probe
            return (0, nil)
        }
        let target = probe.buildings.indices.dropFirst(buildings.count).first ?? buildings.lastIndex { !$0.done }
        accept(items, at: now, delivery: engine.handoff(target.map { probe.buildings[$0].design.kind }, count: n))
        return (n, Delivery(start: now, count: n, target: target))
    }
}

/// Runs the pixel generator from the art study (JS/) in JavaScriptCore. The town is composed for a 512×320 canvas;
/// the host scales frames by an integer factor with nearest-neighbour sampling.
public final class PixelEngine {
    public static let width = 512
    public static let height = 320

    private let engine: JSValue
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
        let input: [String: Any] = [
            "W": width, "H": height, "time": dusk ? "dusk" : "day", "now": t.timeIntervalSince1970, "reduce": reduceMotion,
            "replay": replay.map { ["start": $0.start.timeIntervalSince1970, "speed": $0.speed] } ?? NSNull(),
            "townSeed": town.key.prefix(4).reduce(0) { $0 << 8 | Int($1) } % 100_000,
            "population": town.population, "highlight": highlight ?? 0,
            "collapseDuration": Rules.collapseDuration,
            "buildings": town.buildings.map { b -> [String: Any] in
                ["kind": b.design.kind.art, "size": b.design.size, "seed": b.design.seed, "worker": b.worker ?? -1,
                 "lot": b.lot, "serial": b.serial, "selectable": b.canDemolish,
                 "demolition": b.demolition.map { $0.timeIntervalSince1970 } ?? NSNull(),
                 "start": b.start.map { $0.timeIntervalSince1970 } ?? NSNull()]
            },
            "flights": deliveries.map { run -> [String: Any] in
                ["start": run.start.timeIntervalSince1970, "count": run.count,
                 "target": run.target.map { town.buildings[$0].lot } ?? -1,
                 "kind": run.target.map { town.buildings[$0].design.kind.art } ?? "cottage"]
            },
        ]
        let json = String(data: try! JSONSerialization.data(withJSONObject: input), encoding: .utf8)!
        return pixels(engine.invokeMethod("frame", withArguments: [json]), width, height)
    }

    private func pixels(_ buffer: JSValue, _ width: Int, _ height: Int) -> PixelImage {
        let ctx = buffer.context.jsGlobalContextRef
        let count = width * height
        precondition(JSObjectGetTypedArrayLength(ctx, buffer.jsValueRef, nil) == count)
        let bytes = JSObjectGetTypedArrayBytesPtr(ctx, buffer.jsValueRef, nil)!.assumingMemoryBound(to: UInt8.self)
        return PixelImage(width: width, height: height, pixels: (0..<count).map { palette[Int(bytes[$0])] })
    }
}
