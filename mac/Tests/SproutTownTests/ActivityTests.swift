import AppKit
import SwiftUI
import XCTest
@testable import SproutMac
@testable import SproutTown

final class ActivityTests: XCTestCase {
    func testSamplesCountOnlyDifferencesAndSkipSleep() {
        func sample(_ at: TimeInterval, idle: TimeInterval = 0, board: Int = 1, hands: Hands? = nil, copied: Bool = false) -> ActivitySample {
            ActivitySample(time: Date(timeIntervalSince1970: 1_800_000_000 + at), idle: idle, board: board, hands: hands, copied: copied)
        }
        func done(_ next: ActivitySample, _ previous: ActivitySample) -> [Habit: Double] {
            var next = next
            return next.habits(since: previous).done
        }
        let start = sample(0)
        XCTAssertEqual(done(start, start), [:])
        XCTAssertEqual(done(sample(2), start), [.working: 2])
        var away = sample(2, idle: ActivitySample.pause)
        XCTAssertEqual(away.habits(since: start).away, 2)
        XCTAssertEqual(done(away, start), [:])
        XCTAssertEqual(done(sample(2, board: 4), start), [.working: 2, .copying: 1], "once, however often the counter moved")
        // How often a key went down between two looks makes no difference, and nothing is told of it.
        let still = sample(0, hands: Hands())
        for (hands, habits) in [(Hands(), []), (Hands(keys: 1), [.typing]), (Hands(keys: 60), [.typing]),
                                (Hands(keys: 1, buttons: 2, wheel: 3), [.typing, .clicking, .scrolling])] as [(Hands, [Habit])] {
            XCTAssertEqual(done(sample(2, hands: hands), still), Dictionary(uniqueKeysWithValues: ([.working] + habits).map { ($0, 2) }))
        }
        XCTAssertEqual(done(sample(2, idle: ActivitySample.pause, hands: Hands(keys: 1)), still), [:])
        XCTAssertEqual(done(sample(2, hands: Hands(keys: 9)), start), [.working: 2], "just agreed to")
        XCTAssertEqual(done(sample(3600, board: 9), start), [:], "slept in between")
        XCTAssertEqual(done(sample(-5), start), [:], "the clock was set back")
    }

    /// Nobody tells when another app pastes: the first key after something was copied stands for it, once.
    func testTheFirstKeyAfterACopyIsAPaste() {
        var last = ActivitySample(time: Date(timeIntervalSince1970: 1_800_000_000), idle: 0, board: 1, hands: Hands())
        func look(board: Int, keys: UInt32) -> Double? {
            var next = ActivitySample(time: last.time + 2, idle: 0, board: board, hands: Hands(keys: keys))
            defer { last = next }
            return next.habits(since: last).done[.pasting]
        }
        XCTAssertNil(look(board: 1, keys: 5))
        XCTAssertNil(look(board: 2, keys: 7), "those keys copied")
        XCTAssertNil(look(board: 2, keys: 7))
        XCTAssertEqual(look(board: 2, keys: 9), 1)
        XCTAssertNil(look(board: 2, keys: 12))
    }

    @MainActor
    func testTheMonitorSavesInBatchesAndDropsYesterday() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { Village(key: Village.exampleKey) }, monitor = ActivityMonitor(town: model)
        let midnight = Calendar.current.startOfDay(for: Date())
        func look(_ at: TimeInterval, idle: TimeInterval = 0) { monitor.take(ActivitySample(time: midnight + at, idle: idle, board: 0)) }
        for at in stride(from: -40.0, through: -2, by: 2) { look(at) }
        XCTAssertEqual(model.status.today.amount(of: .working), 30)
        look(0)
        let yesterday = model.village.status(at: midnight - 1), today = model.village.status(at: midnight)
        XCTAssertEqual(yesterday.today.amount(of: .working), 38)
        XCTAssertEqual(today.today.amount(of: .working), 0)
        for at in stride(from: 2.0, through: 34, by: 2) { look(at, idle: 400) }
        XCTAssertTrue(model.resting)
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(Village.load(from: url)).status(at: midnight + 34).today.away, 28)
    }

    /// The first five minutes away count as work, but five minutes away are a break all the same, welcomed on the return.
    @MainActor
    func testAFiveMinuteBreakIsNoticed() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { Village(key: Village.exampleKey) }, monitor = ActivityMonitor(town: model)
        var at = Calendar.current.startOfDay(for: Date())
        func spend(_ minutes: Double, away: Bool = false, asleep: Bool = false) -> Int {
            for second in stride(from: 2.0, through: minutes * 60, by: 2) {
                at += 2
                monitor.take(ActivitySample(time: at, idle: asleep ? .infinity : away ? second : 0, board: 0))
            }
            return Int(model.village.status(at: at).today.amount(of: .resting))
        }
        XCTAssertEqual(spend(26), 0)
        XCTAssertEqual(spend(4.8, away: true), 0)
        XCTAssertEqual(spend(1), 0, "hardly away")
        XCTAssertEqual(spend(0.2, asleep: true), 0)
        XCTAssertEqual(spend(1), 0, "the display was off for a moment")
        XCTAssertEqual(spend(5.8, away: true), 0, "not back yet")
        XCTAssertEqual(spend(1), 1)
        XCTAssertEqual(spend(6, away: true), 1)
        XCTAssertEqual(spend(1), 1, "hardly at work since")
    }

    /// Someone who agreed before typing was counted sees the switch already on: the menu bar must bring the question itself,
    /// even in a window opened that moment, and only the answer turns it on.
    @MainActor
    func testTheMenuAsksBeforeCountingTheHands() throws {
        let support = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
        let keys = ["trackTownActivity", "trackTownHands", "tutorialCompleted"], defaults = UserDefaults.standard
        defer { keys.forEach(defaults.removeObject); try? FileManager.default.removeItem(at: support) }
        defaults.set(true, forKey: "trackTownActivity")
        defaults.set(true, forKey: "tutorialCompleted")
        let town = Village(key: Village.exampleKey)
        town.gift()
        try town.save(to: support.appendingPathComponent("village.json"))
        let model = AppModel(support: support)
        XCTAssertFalse(model.needsTutorial)

        _ = NSApplication.shared
        let window = NSWindow(contentRect: NSRect(x: -4000, y: -4000, width: 980, height: 740), styleMask: [.titled], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.alphaValue = 0
        model.openTown = {
            window.contentView = NSHostingView(rootView: ContentView().environmentObject(model))
            window.orderBack(nil)
        }
        model.askToCount()
        let deadline = Date() + 5
        while window.attachedSheet == nil, Date() < deadline { RunLoop.main.run(until: Date() + 0.05) }
        let sheet = try XCTUnwrap(window.attachedSheet, "the question never came")
        XCTAssertTrue(model.tracking)
        XCTAssertFalse(model.trackingHands, "not before the answer")
        window.endSheet(sheet)
        window.close()
    }

    @MainActor
    func testTheJournalTakesTheFirstClickOnTheWallpaper() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let view = TownView(TownModel(url: url) { Village(key: Village.exampleKey) }, place: .desktop)
        XCTAssertTrue(try XCTUnwrap(view.journal).acceptsFirstMouse(for: nil))
    }

    @MainActor
    func testAPasteIntoAnAnnotationIsReportedOnce() {
        // A pasteboard of its own: the user's clipboard is never touched.
        let board = NSPasteboard(name: .init("sprout-tests-\(UUID().uuidString)"))
        defer { board.releaseGlobally() }
        let editor = AnnotationEditor(frame: NSRect(x: 0, y: 0, width: 100, height: 40))
        var pastes = 0
        let token = NotificationCenter.default.addObserver(forName: .annotationPasted, object: nil, queue: nil) { note in
            XCTAssertNil(note.userInfo)
            pastes += 1
        }
        defer { NotificationCenter.default.removeObserver(token) }
        board.clearContents()
        editor.paste(from: board)
        XCTAssertEqual(pastes, 0)
        board.setString("메모", forType: .string)
        editor.paste(from: board)
        XCTAssertEqual(editor.string, "메모")
        XCTAssertEqual(pastes, 1)
    }
}
