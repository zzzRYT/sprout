import Foundation
import XCTest
@testable import SproutTown

/// How fast a town grows at a given number of captures a day. The thresholds in `Rules` and `LandmarkKind`
/// are judged against this, not guessed.
final class GrowthTests: XCTestCase {
    private let epoch = Date(timeIntervalSince1970: 1_800_000_000)

    struct Growth {
        /// Finished buildings and residents at the end of each day.
        var days: [(built: Int, population: Int)] = []
        /// The day (1-based) each milestone was first seen.
        var reached: [String: Int] = [:]
        var longestWait: TimeInterval = 0
    }

    /// `perDay` captures spread over nine working hours, in a fixed made-up mix of content (per cent).
    func grow(perDay: Int, days: Int, mix: [(ContentCategory, Int)]) -> Growth {
        var town = TownState(key: TownState.demoKey, now: epoch), growth = Growth(), n = 0
        let deck = mix.flatMap { Array(repeating: $0.0, count: $0.1) }
        for day in 0..<days {
            for i in 0..<perDay {
                // A fixed shuffle: the same run always gives the same town.
                let roll = (n &* 2_654_435_761) >> 7
                n += 1
                let shot = CaptureFeatures(colors: [RGB(0.9, 0.9, 0.9), RGB(0.8, 0.3, 0.3)], x: Double(roll % 97) / 97, y: 0.5,
                                           area: [0.05, 0.05, 0.2, 0.2, 0.6][roll % 5], shares: [deck[roll % deck.count]: 1])
                town.capture([shot], at: epoch + Double(day) * 86400 + 9 * 3600 + Double(i) * 9 * 3600 / Double(perDay))
            }
            town.advance(to: epoch + Double(day + 1) * 86400)
            growth.days.append((town.built, town.population))
            func mark(_ name: String, _ seen: Bool) { if seen, growth.reached[name] == nil { growth.reached[name] = day + 1 } }
            mark("forest", town.projects.contains { $0.project == .forest && $0.end <= town.clock })
            mark("bridge", town.projects.contains { $0.project == .bridge && $0.end <= town.clock })
            mark("lands", town.openLands.count > 1)
            for landmark in town.monuments where landmark.end <= town.clock { mark(landmark.type.rawValue, true) }
        }
        growth.longestWait = town.buildings.compactMap { b in b.start.map { $0.timeIntervalSince(b.ordered) } }.max() ?? 0
        return growth
    }

    static let office: [(ContentCategory, Int)] = [(.code, 30), (.document, 20), (.other, 20), (.chat, 15), (.table, 5), (.design, 5), (.media, 5)]

    func testThirtyCapturesADayOpenTheLandsInTheFirstWeek() {
        let week = grow(perDay: 30, days: 7, mix: Self.office)
        XCTAssertEqual(week.days.last?.built, 210)
        XCTAssertEqual(week.reached["forest"], 1)
        XCTAssertEqual(week.reached["bridge"], 1)
        XCTAssertNotNil(week.reached["great"])
        XCTAssertNotNil(week.reached["lands"])
        // One capture never waits for the one before it at this pace.
        XCTAssertLessThan(week.longestWait, 600)
    }

    /// `SPROUT_GROWTH_REPORT=<file> swift test --filter GrowthTests` writes the table the thresholds were chosen from.
    func testWritesTheGrowthReportWhenAsked() throws {
        guard let path = ProcessInfo.processInfo.environment["SPROUT_GROWTH_REPORT"] else { throw XCTSkip("no report requested") }
        let mixes = [("일반 업무(기타 20%)", Self.office),
                     ("코딩 위주(기타 5%)", [(.code, 70), (.document, 10), (.chat, 10), (.other, 5), (.table, 5)])]
        var text = ""
        for (name, mix) in mixes {
            text += "### \(name)\n\n| 하루 캡처 | 1일 건물 | 7일 건물 | 30일 건물 | 30일 주민 | 숲 개간 | 다리 | 첫 랜드마크 | 새 지역 | "
                + LandmarkKind.allCases.dropFirst().map(\.title).joined(separator: " | ") + " | 가장 긴 착공 대기 |\n|"
                + String(repeating: " --- |", count: 9 + LandmarkKind.allCases.count) + "\n"
            for perDay in [10, 30, 60, 100] {
                let g = grow(perDay: perDay, days: 90, mix: mix)
                let day = { (key: String) in g.reached[key].map { "\($0)일" } ?? "90일 안에 없음" }
                text += "| \(perDay) | \(g.days[0].built) | \(g.days[6].built) | \(g.days[29].built) | \(g.days[29].population) | "
                    + (["forest", "bridge", "great", "lands"] + LandmarkKind.allCases.dropFirst().map(\.rawValue)).map(day).joined(separator: " | ")
                    + " | \(Int(g.longestWait))초 |\n"
            }
            text += "\n"
        }
        try text.write(toFile: path, atomically: true, encoding: .utf8)
    }
}
