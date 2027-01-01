import XCTest
@testable import SproutTown

final class PaceTests: XCTestCase {
    private func settled(_ pace: inout Pace, at cost: TimeInterval) -> Int {
        for _ in 0..<200 { pace.add(cost) }
        return pace.limit
    }

    func testASlowComputerShowsFewerFramesAndAQuickOneAllOfThem() {
        var pace = Pace()
        XCTAssertEqual(pace.limit, 60)
        XCTAssertEqual(settled(&pace, at: 0.001), 60)
        XCTAssertEqual(settled(&pace, at: 0.006), 30)
        XCTAssertEqual(settled(&pace, at: 0.012), 15)
        XCTAssertEqual(settled(&pace, at: 5), 10) // never a standstill
        XCTAssertEqual(settled(&pace, at: 0.001), 60) // and back once there is room
    }

    func testOneSlowPictureChangesLittleAndTheRateDoesNotHop() {
        var pace = Pace()
        _ = settled(&pace, at: 0.001)
        pace.add(2)
        XCTAssertGreaterThanOrEqual(pace.limit, 15)
        XCTAssertEqual(settled(&pace, at: 0.001), 60)
        XCTAssertEqual(settled(&pace, at: 0.0045), 30)
        XCTAssertEqual(settled(&pace, at: 0.0030), 30) // 18% of a core at 60 a second: not enough room to go back up
    }
}
