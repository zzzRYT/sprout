import XCTest
@testable import SproutTown

final class ClimateTests: XCTestCase {
    private let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Seoul")!
        return c
    }()

    private func date(_ month: Int, _ day: Int, hour: Int = 0, year: Int = 2027) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour))!
    }

    private func climate(_ date: Date, _ scenery: Scenery = Scenery(), seed: UInt64 = 7) -> Climate {
        Climate(scenery, at: date, seed: seed, calendar: calendar)
    }

    func testTheDateTurnsTheSeasonOverTwoWeeks() {
        for (month, season) in [(1, Climate.Season.winter), (4, .spring), (7, .summer), (10, .autumn), (12, .winter)] {
            let c = climate(date(month, 20))
            XCTAssertEqual([c.from, c.to], [season, season])
            XCTAssertEqual(c.mix, 0)
        }
        for (month, old, new) in [(3, Climate.Season.winter, Climate.Season.spring), (6, .spring, .summer), (9, .summer, .autumn), (12, .autumn, .winter)] {
            let first = date(month, 1)
            for (days, mix) in [(-3.5, 0.25), (0, 0.5), (3.5, 0.75)] {
                let c = climate(first + days * 86400)
                XCTAssertEqual([c.from, c.to], [old, new])
                XCTAssertEqual(c.mix, mix, accuracy: 0.001)
            }
            XCTAssertEqual(climate(first - 8 * 86400).to, old)
            XCTAssertEqual(climate(first + 8 * 86400).from, new)
        }
    }

    func testTheSkyFollowsTheSeasonAndNeverJumps() {
        for seed in [UInt64(3), 0xDEAD_BEEF_1234_5678] {
            var wetHours = [Climate.Season: Int](), hours = [Climate.Season: Int](), last: Climate?
            for hour in 0..<(365 * 24) {
                let c = climate(date(1, 1) + Double(hour) * 3600, seed: seed)
                for value in [c.mix, c.rain, c.snow, c.cover, c.wet] { XCTAssertTrue((0...1).contains(value)) }
                if c.from == c.to {
                    hours[c.from, default: 0] += 1
                    if c.rain + c.snow > 0.15 { wetHours[c.from, default: 0] += 1 }
                    if c.from == .winter { XCTAssertEqual(c.rain, 0); XCTAssertGreaterThan(c.cover, 0.35) } else { XCTAssertEqual(c.snow + c.cover, 0) }
                }
                if let last {
                    // Within an hour a downpour may half fill the puddles, a blizzard only adds a dusting.
                    XCTAssertLessThan(abs(c.cover - last.cover), 0.08)
                    XCTAssertLessThan(abs(c.wet - last.wet), 0.6)
                }
                last = c
            }
            for season in [Climate.Season.spring, .summer, .autumn, .winter] {
                XCTAssertTrue((0.05...0.4).contains(Double(wetHours[season] ?? 0) / Double(hours[season]!)))
            }
        }
        XCTAssertEqual(climate(date(7, 9, hour: 15)), climate(date(7, 9, hour: 15)))
    }

    /// web/sky.js counts the same, so a town that moves to a browser keeps its weather. web/test.mjs has these numbers too.
    func testTheBrowserVersionHasTheSameSky() {
        let town = Village(key: Village.exampleKey)
        let skies: [(Double, Climate.Season, Climate.Season, [Double])] = [
            (1799638945, .winter, .winter, [0, 0, 0.70141871, 0.85181141, 0]),
            (1803634180, .winter, .spring, [0.34075728, 0, 0, 0.34538626, 0.44928351]),
            (1819615120, .summer, .autumn, [0.40965608, 0.63439044, 0, 0, 0.75380103]),
            (1859567470, .autumn, .winter, [0.79618882, 0, 0, 0.3600949, 0]),
        ]
        for (wall, from, to, values) in skies {
            let c = Scenery().climate(at: Date(timeIntervalSince1970: wall), over: town, calendar: calendar)!
            XCTAssertEqual([c.from, c.to], [from, to])
            for (value, expected) in zip([c.mix, c.rain, c.snow, c.cover, c.wet], values) { XCTAssertEqual(value, expected, accuracy: 1e-6) }
        }
    }

    func testAChosenSkyStays() {
        let town = Village(key: Village.exampleKey)
        XCTAssertNil(Scenery(season: .off, weather: .rain).climate(at: date(7, 1), over: town, calendar: calendar))
        XCTAssertEqual(climate(date(7, 1), Scenery(season: .winter, weather: .clear)).snow, 0)
        XCTAssertGreaterThan(climate(date(7, 1), Scenery(season: .winter, weather: .clear)).cover, 0.3)
        XCTAssertGreaterThan(climate(date(1, 9), Scenery(weather: .rain)).rain, 0.5)
        XCTAssertGreaterThan(climate(date(7, 1), Scenery(weather: .snow)).cover, 0.5)
    }

    /// Seasons colour the town; they never move or rebuild a house.
    func testSnowLiesOnTheRoofsOfTheSameHouses() {
        let now = date(1, 9, hour: 12), town = Village(key: Village.exampleKey), view = town.picture()
        town.example()
        func picture(_ climate: Climate?, after seconds: Double = 0) -> [UInt32] {
            view.frame(Camera(), width: 400, height: 320, at: now + seconds, dusk: false, reduceMotion: true, climate: climate).pixels
        }
        func standing() -> [Int?] { stride(from: 0, to: 400 * 320, by: 37).map { view.building(x: $0 % 400, y: $0 / 400) } }
        let plain = picture(nil), sites = standing()
        let snowy = picture(climate(now, Scenery(season: .winter, weather: .snow)))
        XCTAssertEqual(standing(), sites)
        let white = Set<UInt32>([0xFFC3DCF2, 0xFFE6F3FC, 0xFFFBFEFF])
        XCTAssertLessThan(plain.filter(white.contains).count, 1_000)
        XCTAssertGreaterThan(snowy.filter(white.contains).count, 20_000)
        // Reduced motion: nothing falls, so the picture rests.
        XCTAssertEqual(picture(climate(now, Scenery(season: .winter, weather: .snow)), after: 1), snowy)
        // Taking the seasons away brings the old picture back to the pixel.
        XCTAssertEqual(picture(nil, after: 2), plain)
    }
}
