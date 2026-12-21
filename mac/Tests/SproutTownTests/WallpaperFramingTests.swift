import XCTest
@testable import SproutTown

final class WallpaperFramingTests: XCTestCase {
    private let epoch = Date(timeIntervalSince1970: 1_900_000_000)

    func testDisplayCoverageThroughTerritoryGrowth() {
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: epoch)
        let displays = [(2560, 1600), (1440, 900), (1920, 1080), (3840, 2160), (3440, 1440), (1080, 1920)]
        // Forest, bridge, new regions, both hillside streets and successive terraces.
        for count in [1, 6, 12, 21, 24, 50, 53, 56, 87, 322, 744] {
            town.capture(shots(count - town.accepted), at: town.clock)
            town.advance(to: town.clock + 86400)
            let street = engine.lines(town).last!.line
            let rise = max(0, (street - 16) / 10) * 10
            for (w, h) in displays {
                let fit = engine.fit(town, physicalWidth: w, physicalHeight: h)
                XCTAssertGreaterThanOrEqual(fit.scale, 1)
                // Measure inside the physical viewport, excluding fractional edge pixels.
                XCTAssertGreaterThan(w / fit.scale, 616)
                XCTAssertGreaterThan(h / fit.scale, 304 + 72 + rise)
                XCTAssertLessThan(fit.width * fit.scale - w, fit.scale)
                XCTAssertLessThan(fit.height * fit.scale - h, fit.scale)
                XCTAssertGreaterThanOrEqual(fit.width * fit.scale, w)
                XCTAssertGreaterThanOrEqual(fit.height * fit.scale, h)
            }
        }
        let valley = engine.fit(town, physicalWidth: 2560, physicalHeight: 1600)
        for land in [Land.river, .hill] {
            XCTAssertTrue(town.select(land))
            let empty = engine.fit(town, physicalWidth: 2560, physicalHeight: 1600)
            XCTAssertGreaterThan(empty.scale, valley.scale)
        }
    }

    func testWallpaperNeverSlicesSideLotsOrDropsTheBackRow() throws {
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: epoch)
        for count in [21, 27, 744] {
            town.capture(shots(count - town.accepted), at: town.clock)
            town.advance(to: town.clock + 86400)
            let fit = engine.fit(town, physicalWidth: 2560, physicalHeight: 1600)
            let image = engine.frame(town, at: town.clock, width: fit.width, height: fit.height,
                                     dusk: false, reduceMotion: true)
            for x in [0, image.width - 1] {
                XCTAssertFalse((0..<image.height).contains { engine.buildingSerial(x: x, y: $0) != nil })
            }
            for y in [0, image.height - 1] {
                XCTAssertFalse((0..<image.width).contains { engine.buildingSerial(x: $0, y: y) != nil })
            }
            // The plaza projects down the centre. In daylight its tan paving
            // must give way to green fields before reaching the bottom edge.
            let front = image.pixels[(image.height - 2) * image.width + image.width / 2]
            XCTAssertGreaterThan((front >> 8) & 255, (front >> 16) & 255)
            // An entirely culled lot would also leave an empty border.
            let point = try XCTUnwrap(engine.landing(lot: town.buildings.last!.lot))
            XCTAssertGreaterThan(point.y, 30)
            XCTAssertLessThan(point.y, image.height - 30)
            if count == 744 {
                // The last terrace starts at lot 711 in this synthetic town.
                let visible = stride(from: 0, to: image.height / 3, by: 2).contains { y in
                    stride(from: 0, to: image.width, by: 3).contains { x in
                        (engine.buildingSerial(x: x, y: y) ?? 0) >= 711
                    }
                }
                XCTAssertTrue(visible)
            }
        }
    }
}
