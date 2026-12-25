import Foundation
import JavaScriptCore

/// 32-bit premultiplied ARGB pixels (0xAARRGGBB) at logical resolution.
public struct PixelImage {
    public let width: Int
    public let height: Int
    public var pixels: [UInt32]
}

/// One run of materials for a lot: the starter cottage's gift flies there, a capture's is carried there above
/// the desktop and only appears on arrival. In memory only: after a relaunch the saved start times carry on.
public struct Delivery {
    public let start: Date
    public let count: Int
    /// Index of the building the materials land at; nil lands them on the plaza.
    public let target: Int?
    /// Not drawn in the air: the pile shows up when construction may begin.
    public let quiet: Bool

    public init(start: Date, count: Int, target: Int?, quiet: Bool = false) {
        self.start = start
        self.count = count
        self.target = target
        self.quiet = quiet
    }
}

public extension TownState {
    /// One real, short build for a new town. Bypasses the capture count entirely.
    mutating func startFirstCottage(at now: Date, flyingWith engine: PixelEngine) -> Delivery? {
        guard buildings.isEmpty else { return nil }
        advance(to: now)
        let delivery = Delivery(start: clock, count: 3, target: 0)
        order(.cottage, .s, delivery: engine.handoff(.cottage, count: delivery.count), starter: true)
        startQueued(at: clock)
        return delivery
    }
}

/// Runs the pixel generator from the art study (JS/) in JavaScriptCore. A full town is composed for a 748×484 canvas;
/// the host scales frames by an integer factor with nearest-neighbour sampling.
public final class PixelEngine {
    /// Every house of a full town; only the bare corners of the outermost roads may run past the sides.
    public static let width = 748
    public static let height = 484

    /// The least canvas that shows the whole town, so a small one is seen from closer by.
    public static func canvas(for town: TownState) -> (width: Int, height: Int) {
        guard let plan = town.lanePlan(town.land) else { return (512, 320) }
        let far = Set(plan.far), merged = Set(town.lots.filter { $0.land == town.land }.enumerated().filter { $1.mergedInto != nil }.map(\.offset))
        // The first 22 addresses surround the square, the next 20 complete the ring of blocks around it (JS/lanes.js).
        switch plan.slots.indices.filter({ !far.contains($0) || !merged.contains($0) }).map({ plan.slots[$0] }).max() ?? 0 {
        case ..<22: return (500, 385)
        case ..<42: return (600, 440)
        default: return (width, height)
        }
    }

    let engine: JSValue
    private var lastLedger: ArraySlice<Building>?
    private var lastLand: Land?
    private var lastMonuments: [Landmark]?
    private var lastHeight: Int?
    /// Where each lot of the land on show sits in the last frame's list.
    private var addresses = [Int: Int]()
    /// For questions about the layout and timing. It never draws a town, so everyone shares it.
    public static let planner = PixelEngine()

    static func mergeSite(in town: TownState, region: Land, kinds: [LandmarkKind]) -> MergeSite? {
        let plan = town.lanePlan(region), legacy = plan == nil
        let originals = town.buildings.lazy.filter { $0.land == region && $0.generation == nil }.prefix(legacy ? 57 : LanePlan.lots)
        let lots = town.lots
        let input: [[String: Any]] = originals.enumerated().map { i, original in
            let now = lots[original.lot]
            return ["kind": original.footprint.kind.art, "seed": original.footprint.seed, "size": original.footprint.size,
                    "slot": plan?.slots[i] ?? i, "serial": now.serial, "ready": now.canDemolish, "cottage": now.design.kind == .cottage]
        }
        let result = planner.engine.invokeMethod("mergeSite", withArguments: [legacy, input, kinds.map { ["type": $0.rawValue, "size": $0.size.label] }])!
        guard !result.isNull, let json = result.toString() else { return nil }
        return try? JSONDecoder().decode(MergeSite.self, from: Data(json.utf8))
    }

    static func lanePlan(lots: Int, monuments: [[String: Any]]) -> LanePlan? {
        let result = planner.engine.invokeMethod("plan", withArguments: [lots, monuments])!
        guard !result.isNull, let json = result.toString() else { return nil }
        return try? JSONDecoder().decode(LanePlan.self, from: Data(json.utf8))
    }
    private var palette: [UInt32]

    public init() {
        let context = JSContext()!
        context.exceptionHandler = { _, error in NSLog("Sprout engine: \(error?.toString() ?? "unknown error")") }
        for name in ["pixelgen", "house", "folk", "scenes", "life", "flight", "collapse", "monuments", "landmark", "territory", "weather", "country", "helper", "lanes", "engine"] {
            let url = Bundle.module.url(forResource: name, withExtension: "js", subdirectory: "JS")!
            context.evaluateScript(try! String(contentsOf: url), withSourceURL: url)
        }
        engine = context.objectForKeyedSubscript("SproutEngine")
        palette = (engine.invokeMethod("palette", withArguments: []).toArray() as! [[Int]]).map {
            0xFF00_0000 | UInt32($0[0]) << 16 | UInt32($0[1]) << 8 | UInt32($0[2])
        }
        palette += Array(repeating: 0xFF00_0000, count: max(0, 256 - palette.count))
    }

    /// Largest integer scale that fits the town, and the logical canvas that covers the whole display.
    public static func fit(_ town: TownState, physicalWidth pw: Int, physicalHeight ph: Int) -> (scale: Int, width: Int, height: Int) {
        let canvas = canvas(for: town)
        let scale = max(1, min(pw / canvas.width, ph / canvas.height))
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
            ["kind": $0.footprint.kind.art, "size": $0.footprint.size, "seed": $0.footprint.seed]
        }
        let plan = town.lanePlan(town.land)
        return (engine.invokeMethod("place", withArguments: [list, plan?.slots ?? NSNull()]).toArray() as! [[String: Any]]).map {
            let n = $0["line"] as! Int, line = engine.invokeMethod("line", withArguments: [n, plan == nil]).toDictionary()!
            return (n, [line["i"] as! Int, line["j"] as! Int], (line["S"] as! NSNumber).intValue)
        }
    }

    /// A free-running, synthetic demonstration, independent of the saved construction clock.
    public func constructionPreview(seconds: TimeInterval, width: Int, height: Int) -> PixelImage {
        pixels(engine.invokeMethod("squareFrame", withArguments: [seconds, width, height, Rules.duration(.photoStudio, .m)]), width, height)
    }

    /// The renderer retains the frontmost owner of each pixel in the last frame.
    public func buildingSerial(x: Int, y: Int) -> Int? {
        let serial = Int(engine.invokeMethod("pick", withArguments: [x, y]).toInt32())
        return serial != 0 ? serial : nil
    }

    /// What was under this pixel of the last frame that wants the user's help.
    public enum Call: Equatable {
        case favor(Int)
        /// A resident with a wish; the wishes are answered on the board.
        case wish
    }

    public func call(x: Int, y: Int) -> Call? {
        let id = Int(engine.invokeMethod("asks", withArguments: [x, y]).toInt32())
        return id == 0 ? nil : id < 0 ? .wish : .favor(id)
    }

    /// How much of the game the picture shows: everything, only what the thanks put up (for a still nobody can click),
    /// or the town as it was before the game.
    public enum Game { case full, thanks, hidden }

    private func picture(_ helper: Helper, feasting: Bool, calls: Bool) -> [String: Any] {
        ["stage": helper.stage, "feast": feasting, "wishes": calls ? helper.wishes.map(\.resident) : [],
         "cheer": helper.lastThanks.map { $0.timeIntervalSince1970 as Any } ?? NSNull(),
         "favors": (calls ? helper.favors : []).map { favor -> [String: Any] in
             ["id": favor.id, "kind": favor.kind.rawValue, "helped": favor.helped.map { $0.timeIntervalSince1970 as Any } ?? NSNull()]
         }]
    }

    public func frame(_ town: TownState, deliveries: [Delivery] = [], at now: Date, width: Int, height: Int,
                      dusk: Bool, reduceMotion: Bool, highlight: Int? = nil,
                      speed: TownSpeed? = nil, everyone: Bool = false, resting: Bool = false, art: Scenery.Art = .village, climate: Climate? = nil, game: Game = .full,
                      replay: (start: Date, speed: Double)? = nil) -> PixelImage {
        let t = replay == nil ? max(now, town.clock) : now
        var input: [String: Any] = [
            "W": width, "H": height, "time": dusk ? "dusk" : "day", "now": t.timeIntervalSince1970, "reduce": reduceMotion,
            "replay": replay.map { ["start": $0.start.timeIntervalSince1970, "speed": $0.speed] } ?? NSNull(),
            "townSeed": town.key.prefix(4).reduce(0) { $0 << 8 | Int($1) } % 100_000,
            "speed": speed?.rawValue ?? 0, "population": town.population, "highlight": highlight ?? 0,
            "everyone": everyone, "resting": resting, "ripeness": town.journal?.ripeness ?? 0,
            "materials": town.materials, "switches": town.journal?.switches ?? 0,
            "collapseDuration": Rules.collapseDuration,
            "land": town.land.rawValue,
            "classic": art == .classic, "climate": climate?.input ?? NSNull(), "helper": town.helper.flatMap { game == .hidden ? nil : picture($0, feasting: town.feasting, calls: game == .full) } ?? NSNull(),
            "clearing": town.projects.map { project in
                min(1, max(0, t.timeIntervalSince(project.start) / project.end.timeIntervalSince(project.start)))
            },
            "flights": deliveries.filter { run in
                run.target.map {
                    let b = town.buildings[$0]
                    return (b.isStarter == true || b.patron != nil || b.design.look != nil) && b.land == town.land
                } ?? false
            }.map { run -> [String: Any] in
                ["start": run.start.timeIntervalSince1970, "count": run.count, "quiet": run.quiet,
                 "target": run.target.map { town.buildings[$0].lot } ?? -1,
                 "kind": run.target.map { town.buildings[$0].design.kind.art } ?? "cottage"]
            },
        ]
        let canvas = Self.canvas(for: town)
        input["canvas"] = [canvas.width, canvas.height]
        // Streets rarely change. Keep their immutable descriptions in the JS
        // context across display callbacks instead of encoding every house at 60 Hz.
        // Keep the next sites and their full street in view. A street fits
        // at most four houses. The rest stay in the saved construction queue.
        let ledger = town.buildings.prefix(town.scheduled.count + 16)
        if lastLand != town.land || lastLedger != ledger || lastMonuments != town.monuments || lastHeight != height {
            lastHeight = height
            lastLand = town.land
            lastLedger = ledger
            lastMonuments = town.monuments
            addresses = [:]
            // Hillside terraces move ten pixels up per ten streets, starting
            // 21 pixels below the origin. Cull only lots guaranteed to be
            // above the canvas. Rebuilds of visible lots retain their history.
            let origin = 72 + (height - 320 + 1) / 2
            let lotBound = 4 * (16 + 10 * max(1, (origin + 39) / 10))
            var local: [Building] = []
            for b in ledger where b.land == town.land {
                if addresses[b.lot] == nil {
                    guard addresses.count < lotBound else { continue }
                    addresses[b.lot] = addresses.count
                }
                local.append(b)
            }
            let landmarks = town.monuments.filter { $0.land == town.land }
            var collapse = [Int: Double]()
            for lm in landmarks {
                for (index, id) in lm.consumed.enumerated() {
                    collapse[id] = lm.ordered.timeIntervalSince1970 + Double(index) * Rules.collapseSpacing
                }
            }
            let plan = town.lanePlan(town.land)
            input["legacy"] = plan == nil
            input["slots"] = plan?.slots ?? []
            input["far"] = plan?.far ?? []
            input["landmarks"] = landmarks.map { lm -> [String: Any] in
                ["serial": lm.serial, "type": lm.type.rawValue, "size": lm.type.size.label, "seed": lm.seed, "version": lm.artVersion,
                 "identity": lm.identity?.rawValue ?? "", "lines": plan?.moved[lm.serial]?.lines ?? lm.lines, "x": plan?.moved[lm.serial]?.x ?? lm.x, "consumed": lm.consumed,
                 "ordered": lm.ordered.timeIntervalSince1970, "start": lm.start.timeIntervalSince1970,
                 "end": lm.end.timeIntervalSince1970, "demolition": lm.demolition.map { $0.timeIntervalSince1970 } ?? NSNull()]
            }
            input["neighbours"] = Land.allCases.filter { $0 != town.land }.map { other -> [String: Any] in
                let built = ledger.filter { $0.land == other && $0.canDemolish }
                let landmarks = town.monuments.filter { $0.land == other && $0.demolition == nil }
                return ["land": other.rawValue, "count": built.count,
                        "roofs": built.prefix(10).map { $0.design.seed },
                        "towers": landmarks.map { ["kind": $0.type.rawValue, "end": $0.end.timeIntervalSince1970] as [String: Any] }]
            }
            func look(_ design: Design) -> Any {
                design.look.map { ["wall": $0.wall, "wall2": $0.wall2 ?? $0.wall, "roof": $0.roof, "door": $0.door,
                                   "tag": $0.tag?.rawValue ?? "",
                                   "ornaments": ($0.ornaments ?? []).map(\.rawValue)] as [String: Any] } ?? NSNull()
            }
            input["buildings"] = local.map { b -> [String: Any] in
                ["kind": b.design.kind.art, "size": b.design.size, "seed": b.design.seed, "worker": b.worker ?? -1,
                 "duration": b.duration, "starter": b.isStarter == true,
                 "through": b.street?.through ?? 0, "frozen": b.street?.time.timeIntervalSince1970 ?? 0,
                 "look": look(b.design),
                 "draft": b.draft.map { ["kind": $0.design.kind.art, "size": $0.design.size, "seed": $0.design.seed,
                                         "look": look($0.design), "until": $0.until.timeIntervalSince1970] as [String: Any] } ?? NSNull(),
                 "lot": addresses[b.lot]!, "serial": b.serial, "selectable": b.canDemolish,
                 "merge": collapse[b.serial].map { $0 as Any } ?? NSNull(),
                 "demolition": b.demolition.map { $0.timeIntervalSince1970 } ?? NSNull(),
                 "start": b.start.map { $0.timeIntervalSince1970 } ?? NSNull()]
            }
        }
        // Lots are numbered across all lands; the frame lists only this land's.
        input["flights"] = (input["flights"] as! [[String: Any]]).map { $0.merging(["target": addresses[$0["target"] as! Int] ?? -1]) { $1 } }
        let json = String(data: try! JSONSerialization.data(withJSONObject: input), encoding: .utf8)!
        return pixels(engine.invokeMethod("frame", withArguments: [json]), width, height)
    }

    /// Canvas pixel of the last frame where the materials for `lot` land; nil when that lot is not in it.
    public func landing(lot: Int) -> (x: Int, y: Int)? {
        guard let address = addresses[lot],
              let point = engine.invokeMethod("site", withArguments: [address]).toArray() as? [Int], point.count == 2 else { return nil }
        return (point[0], point[1])
    }

    /// Render a completed building by itself, without occluders, moving
    /// sprites, or shadows cast by other buildings. Uses the last frame's pieces.
    public func isolatedSprite(serial: Int) -> PixelImage {
        pixels(engine.invokeMethod("sprite", withArguments: [serial]), 160, 192)
    }

    private func pixels(_ buffer: JSValue, _ width: Int, _ height: Int) -> PixelImage {
        let ctx = buffer.context.jsGlobalContextRef
        let count = width * height
        precondition(JSObjectGetTypedArrayLength(ctx, buffer.jsValueRef, nil) == count)
        let bytes = JSObjectGetTypedArrayBytesPtr(ctx, buffer.jsValueRef, nil)!.assumingMemoryBound(to: UInt8.self)
        // Every pixel of every frame passes here, so without a bounds check each. The palette covers all 256 values.
        let colors = [UInt32](unsafeUninitializedCapacity: count) { out, filled in
            palette.withUnsafeBufferPointer { for i in 0..<count { out[i] = $0.baseAddress![Int(bytes[i])] } }
            filled = count
        }
        return PixelImage(width: width, height: height, pixels: colors)
    }
}
