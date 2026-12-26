import XCTest
@testable import SproutTown

/// Windows and Linux play by web/town.js, a second copy of the rules in this module. Both replay the plays in
/// web/parity.json: here, and in web/test.mjs. After changing a rule on purpose, change it there too and record anew:
/// SPROUT_RECORD=1 swift test --filter PortableTests
final class PortableTests: XCTestCase {
    private struct Fixture: Codable {
        struct Play: Codable {
            let name: String
            /// A saved town to go on from, or the key of a new one.
            let key: Data?
            var save: String?
            let start: Double
            let steps: [Step]
            /// Tallies after every tenth step.
            var tallies: [[Double]]
            var ends: [End]
        }
        struct Step: Codable {
            let after: Double
            let what: String
            var number: Int?
        }
        /// Everything about the town after so many steps.
        struct End: Codable {
            let steps: Int
            var town = "", board = "", frame = ""
        }
        struct Sky: Codable {
            let at: Double
            let season, weather: String
            var values: [Double]
            var names: [String]
        }
        var plays: [Play]
        var skies: [Sky]
        /// Name, trade and ordinary day of each habit: a play only meets a few of them.
        var habits: [String]?
    }

    private let calendar: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "Asia/Seoul")!; return c }()
    private let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../web/parity.json").standardizedFileURL

    func testTheBrowserCopyOfTheRulesKnowsTheSamePlays() throws {
        var fixture = try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
        let recording = ProcessInfo.processInfo.environment["SPROUT_RECORD"] != nil
        let engine = PixelEngine()
        engine.engine.context.evaluateScript("(() => { const f = SproutEngine.frame; SproutEngine.frame = j => { SproutEngine.last = j; return f(j) } })()")
        for p in fixture.plays.indices {
            let play = fixture.plays[p]
            if recording, play.key == nil { fixture.plays[p].save = text(try JSONEncoder().encode(demo())) }
            var town = try play.key.map { TownState(key: $0, now: date(play.start)) } ?? JSONDecoder().decode(TownState.self, from: Data(fixture.plays[p].save!.utf8))
            var wall = date(play.start), tallies = [[Double]](), delivery: Delivery?
            for (i, step) in play.steps.enumerated() {
                wall += step.after
                town.tick(at: wall)
                delivery = act(step, on: &town, at: wall, with: engine) ?? delivery
                while let reply = town.grow(delivery: { engine.handoff($0, count: 3) }) {
                    if let building = reply.building { delivery = Delivery(start: town.clock, count: 3, target: building) }
                }
                if i % 10 == 9 {
                    tallies.append([town.clock.timeIntervalSinceReferenceDate, Double(town.materials), Double(town.board.thanks), Double(town.built),
                                    Double(town.population), Double(town.buildings.count), Double(town.monuments.count), Double(town.helper?.issued ?? 0)])
                }
                guard let e = play.ends.firstIndex(where: { $0.steps == i + 1 }) else { continue }
                _ = engine.frame(town, deliveries: delivery.map { [$0] } ?? [], at: town.clock, width: 748, height: 484 + e, dusk: PixelEngine.isDusk(wall, calendar: calendar),
                                 reduceMotion: false, speed: town.speed, climate: Scenery().climate(at: wall, over: town, calendar: calendar))
                let end = Fixture.End(steps: i + 1, town: text(try JSONEncoder().encode(town)), board: text(try JSONSerialization.data(withJSONObject: picture(town), options: .sortedKeys)),
                                      frame: engine.engine.forProperty("last").toString())
                if recording { fixture.plays[p].ends[e] = end; continue }
                for (part, now, then) in [("town", end.town, play.ends[e].town), ("board", end.board, play.ends[e].board), ("frame", end.frame, play.ends[e].frame)] {
                    XCTAssertEqual(try object(now), try object(then), "\(play.name), \(part) after \(i + 1) steps")
                }
            }
            if recording { fixture.plays[p].tallies = tallies } else { XCTAssertEqual(tallies, play.tallies, play.name) }
        }
        for (i, sky) in fixture.skies.enumerated() {
            let town = TownState(key: TownState.demoKey, now: date(0))
            let c = Climate(Scenery(season: .init(rawValue: sky.season)!, weather: .init(rawValue: sky.weather)!), at: date(sky.at),
                            seed: town.key.prefix(8).reduce(0) { $0 << 8 | UInt64($1) }, calendar: calendar)
            let values = [c.mix, c.rain, c.snow, c.cover, c.wet], names = [c.from.rawValue, c.to.rawValue]
            if recording { (fixture.skies[i].values, fixture.skies[i].names) = (values, names); continue }
            XCTAssertEqual(names, sky.names)
            for (a, b) in zip(values, sky.values) { XCTAssertEqual(a, b, accuracy: 1e-9) }
        }
        let habits = Habit.allCases.map { "\($0.name) \($0.kind.rawValue) \(Int($0.ordinary))" }
        if recording { fixture.habits = habits } else { XCTAssertEqual(habits, fixture.habits) }
        if recording {
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
            try encoder.encode(fixture).write(to: url)
        }
    }

    private func act(_ step: Fixture.Step, on town: inout TownState, at wall: Date, with engine: PixelEngine) -> Delivery? {
        let n = step.number ?? 0, h = town.helper
        func some(_ ids: [Int]) -> Int { ids.isEmpty ? 0 : ids[n % ids.count] }
        let help: Help
        switch step.what {
        case "first": return town.startFirstCottage(at: town.clock, flyingWith: engine)
        case "speed": town.setSpeed(TownSpeed(rawValue: n)!, at: wall); return nil
        case "demolish":
            town.demolish(serial: some(town.buildings.filter(\.canDemolish).map(\.serial) + town.monuments.filter { $0.demolition == nil }.map(\.serial)), at: town.clock)
            return nil
        // All a browser knows of the day is the time.
        case "leave": town.record(.work(TimeInterval(n), alone: true, idle: 300), at: wall, calendar: calendar); return nil
        case "work": town.record(.work(TimeInterval(n), alone: true), at: wall, calendar: calendar); return nil
        case "prefer": help = .prefer(some(h?.wishes.map(\.id) ?? []))
        case "pass": help = .pass(some(h?.wishes.map(\.id) ?? []))
        case "tend": help = .tend(some(h?.favors.map(\.id) ?? []))
        default: return nil
        }
        town.help(help, at: wall, calendar: calendar)
        return nil
    }

    private func picture(_ town: TownState) -> [String: Any] {
        let b = town.board
        return ["materials": b.materials, "thanks": b.thanks, "feasting": b.feasting, "next": b.next.map { [$0.name, $0.thanks] as [Any] } ?? [],
                "wishes": b.wishes.map { [$0.who!, $0.text, $0.cost, $0.crowded] as [Any] }, "favors": b.favors.map(\.text), "current": b.current ?? 0, "habit": b.habit?.name ?? "",
                "homes": town.homes, "shortage": town.shortage, "occupied": town.occupied, "vacancies": town.vacancies,
                "names": town.buildings.filter(\.canDemolish).suffix(20).map(\.design.displayName) + town.monuments.map(\.name)]
    }

    /// A town full of captured screens and of someone who types a lot, as only a Mac makes them.
    private func demo() -> TownState {
        var town = TownState.demo(now: date(820_000_000))
        for (habit, amount) in [(Habit.typing, 30_000.0), (.pressing, 7_000), (.carrying, 41)] { town.record(.hands(habit, amount), at: date(820_000_000), calendar: calendar) }
        return town
    }

    private func date(_ seconds: Double) -> Date { Date(timeIntervalSinceReferenceDate: seconds) }
    private func text(_ data: Data) -> String { String(decoding: data, as: UTF8.self) }
    /// Counts by kind are saved in no particular order.
    private func object(_ json: String) throws -> NSDictionary {
        var all = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
        if let list = all["perKind"] as? [Any] {
            all["perKind"] = Dictionary(uniqueKeysWithValues: stride(from: 0, to: list.count, by: 2).map { (list[$0] as! String, list[$0 + 1]) })
        }
        return all as NSDictionary
    }
}
