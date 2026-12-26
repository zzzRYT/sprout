import AppKit
import ServiceManagement
import SproutTown
import SwiftUI

enum TownID: String {
    case mine, demo
}

@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    nonisolated static var supportDirectory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Sprout", isDirectory: true)
    }

    /// The starter cottage is free. Every further building comes from a capture.
    let mine: TownModel
    let capture: CaptureController
    /// Separate store fed only with made-up captures, never the real screen.
    let demo: TownModel
    @Published private(set) var needsTutorial: Bool

    init(support: URL = AppModel.supportDirectory, capture: CaptureController? = nil) {
        mine = TownModel(url: support.appendingPathComponent("town.json")) {
            TownState(key: TownState.randomKey(), now: Date())
        }
        self.capture = capture ?? CaptureController(support: support)
        let first = mine.state.buildings.first
        needsTutorial = first == nil || (first?.isStarter == true && !UserDefaults.standard.bool(forKey: "tutorialCompleted"))
        let defaults = UserDefaults.standard
        wallpaperOn = defaults.object(forKey: "wallpaperOn") == nil ? first != nil : defaults.bool(forKey: "wallpaperOn")
        demo = TownModel(url: support.appendingPathComponent("demo-town.json")) {
            TownState.demo(now: Date())
        }
    }

    private lazy var activities = ActivityMonitor(town: mine)
    @Published private(set) var tracking = UserDefaults.standard.bool(forKey: "trackTownActivity")
    /// Typing, clicks and scrolling came later: whoever agreed to the first counts is asked again before these begin.
    @Published private(set) var trackingHands = UserDefaults.standard.bool(forKey: "trackTownHands")

    /// Whether the settings window is asking to count them.
    @Published var askingConsent = false

    /// Only `ActivityConsent` and the first lesson turn it on, right below the words that say what is counted.
    func track(_ on: Bool) {
        tracking = on
        trackingHands = on
        UserDefaults.standard.set(on, forKey: "trackTownActivity")
        UserDefaults.standard.set(on, forKey: "trackTownHands")
        activities.enable(on, hands: on)
    }
    /// Every resident on the streets, or a crowd of at most 48.
    @Published var showEveryone = UserDefaults.standard.bool(forKey: "showAllResidents") {
        didSet {
            UserDefaults.standard.set(showEveryone, forKey: "showAllResidents")
            mine.showEveryone = showEveryone
            demo.showEveryone = showEveryone
        }
    }
    /// The residents' requests on the wallpaper. Off, it is the plain town it was before the game.
    @Published var askingOnDesktop = UserDefaults.standard.object(forKey: "askingOnDesktop") as? Bool ?? true {
        didSet {
            UserDefaults.standard.set(askingOnDesktop, forKey: "askingOnDesktop")
            mine.askingOnDesktop = askingOnDesktop
            demo.askingOnDesktop = askingOnDesktop
        }
    }
    /// The picture, season and weather of both towns. The town itself never changes with them.
    @Published var scenery = Scenery(
        art: Scenery.Art(rawValue: UserDefaults.standard.string(forKey: "townArt") ?? "") ?? .village,
        season: Scenery.Season(rawValue: UserDefaults.standard.string(forKey: "townSeason") ?? "") ?? .calendar,
        weather: Scenery.Weather(rawValue: UserDefaults.standard.string(forKey: "townWeather") ?? "") ?? .auto
    ) {
        didSet {
            UserDefaults.standard.set(scenery.art.rawValue, forKey: "townArt")
            UserDefaults.standard.set(scenery.season.rawValue, forKey: "townSeason")
            UserDefaults.standard.set(scenery.weather.rawValue, forKey: "townWeather")
            mine.scenery = scenery
            demo.scenery = scenery
        }
    }

    private lazy var wallpaper = WallpaperController(openGame: { [unowned self] in play(wallpaperTown) }) { [unowned self] in town(wallpaperTown) }
    private var game: (window: NSWindow, id: TownID)?

    /// Opens the town in a window of its own, to play instead of only having it behind the icons.
    func play(_ id: TownID) {
        guard !needsTutorial || id == .demo else { return openTown() }
        town(id).boardOpen = true
        if game?.id != id {
            let window = game?.window ?? NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1220, height: 800),
                                                  styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            if game == nil {
                window.isReleasedWhenClosed = false
                window.collectionBehavior = .fullScreenPrimary
                window.center()
            }
            window.title = id == .mine ? "Sprout 마을" : "Sprout 예시 마을"
            window.contentView = NSHostingView(rootView: GameView(town: town(id)))
            game = (window, id)
        }
        NSApp.activate(ignoringOtherApps: true)
        game?.window.makeKeyAndOrderFront(nil)
    }
    /// Brings up the window with the settings and the first lesson.
    var openTown: () -> Void = {}
    func askToCount() {
        openTown()
        // A window opened just now cannot show a dialog until it is up.
        DispatchQueue.main.async { self.askingConsent = true }
    }

    private func captured(_ shot: CaptureFeatures, arrivingAfter seconds: TimeInterval) -> Int {
        guard let building = mine.capture(shot, arrivingAfter: seconds) else {
            wallpaper.showFeedback(mine.state.vacancies == 0
                ? "마을이 가득 찼어요 · 캡처는 계속할 수 있어요"
                : "건축 자재가 부족해요 · 캡처는 완료됐어요")
            return 0
        }
        wallpaper.showFeedback("캡처  ·  \(building.design.displayName) \(building.design.size) 착공")
        wallpaper.refresh()
        return building.serial
    }

    private func settled(_ serial: Int, as shot: CaptureFeatures) {
        guard let building = mine.settle(serial: serial, as: shot) else { return }
        wallpaper.showFeedback("내용 확인  ·  \(building.design.displayName) \(building.design.size)")
        wallpaper.refresh()
    }

    var wallpaperStatus: String {
        guard wallpaperOn else { return "배경화면 꺼짐" }
        return wallpaperTown == .mine ? "내 마을 표시 중" : "예시 마을 표시 중"
    }

    func beginTutorial() {
        guard needsTutorial, mine.state.buildings.isEmpty else { return }
        if wallpaperTown != .mine { wallpaperTown = .mine }
        if !wallpaperOn { wallpaperOn = true }
        do {
            try mine.startFirstCottage()
            wallpaper.refresh()
            refreshStarter()
        } catch {
            alert("첫 집을 저장하지 못했어요. \(error.localizedDescription)")
        }
    }

    private func refreshStarter() {
        guard let first = mine.state.buildings.first, first.isStarter == true,
              let start = first.start, let end = first.end else { return }
        // Keep the lesson in sync even when every window is covered.
        let now = mine.gameTime(at: Date())
        for time in [start, end] where time > now {
            let delay = time.timeIntervalSince(now) / Double(mine.effectiveSpeed.rawValue)
            DispatchQueue.main.asyncAfter(deadline: .now() + delay + 0.1) { [weak self] in
                self?.mine.tick()
                self?.wallpaper.refresh()
            }
        }
    }

    func finishTutorial() {
        UserDefaults.standard.set(true, forKey: "tutorialCompleted")
        needsTutorial = false
    }

    // Never restore an interactive desktop on launch.
    @Published var editingWallpaper = false {
        didSet {
            if editingWallpaper && wallpaperOn {
                wallpaper.setEditing { [weak self] in self?.editingWallpaper = false }
            } else {
                wallpaper.setEditing(nil)
            }
        }
    }

    @Published var wallpaperOn: Bool {
        didSet {
            if editingWallpaper { editingWallpaper = false }
            UserDefaults.standard.set(wallpaperOn, forKey: "wallpaperOn")
            wallpaper.setEnabled(wallpaperOn)
        }
    }

    @Published var wallpaperTown = TownID(rawValue: UserDefaults.standard.string(forKey: "wallpaperTown") ?? "") ?? .mine {
        didSet {
            if editingWallpaper { editingWallpaper = false }
            UserDefaults.standard.set(wallpaperTown.rawValue, forKey: "wallpaperTown")
            wallpaper.setEnabled(wallpaperOn)
        }
    }

    @Published var launchAtLogin = SMAppService.mainApp.status == .enabled {
        didSet {
            do {
                if launchAtLogin { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            } catch {
                alert("로그인 시 시작을 바꾸지 못했어요. 앱 번들(scripts/bundle.sh)로 실행했는지 확인해 주세요.\n\(error.localizedDescription)")
            }
            launchAtLogin = SMAppService.mainApp.status == .enabled
        }
    }

    func town(_ id: TownID) -> TownModel { id == .mine ? mine : demo }

    func start() {
        for id in [TownID.mine, .demo] {
            town(id).notify = { [weak self] text in
                guard let self, self.wallpaperTown == id else { return }
                self.wallpaper.showFeedback(text)
            }
        }
        mine.showEveryone = showEveryone
        demo.showEveryone = showEveryone
        mine.scenery = scenery
        demo.scenery = scenery
        for town in [mine, demo] {
            town.askingOnDesktop = askingOnDesktop
            town.journalOpen = UserDefaults.standard.bool(forKey: "journalOpen")
            town.journalToggled = { UserDefaults.standard.set($0, forKey: "journalOpen") }
            town.deskBoardOpen = UserDefaults.standard.bool(forKey: "boardOpen")
            town.boardToggled = { UserDefaults.standard.set($0, forKey: "boardOpen") }
        }
        activities.enable(tracking, hands: trackingHands)
        capture.didCapture = { [weak self] in self?.activities.event(.capture) }
        capture.onCapture = { [weak self] in self?.captured($0, arrivingAfter: $1) ?? 0 }
        capture.landing = { [weak self] serial, screen in
            guard let self, self.wallpaperOn, self.wallpaperTown == .mine,
                  let building = self.mine.state.buildings.first(where: { $0.serial == serial }) else { return nil }
            return self.wallpaper.landing(lot: building.lot, on: screen)
        }
        capture.onSettle = { [weak self] in self?.settled($0, as: $1) }
        capture.notify = { [weak self] in self?.wallpaper.showFeedback($0) }
        capture.registerHotkeys()
        wallpaper.setEnabled(wallpaperOn)
        refreshStarter()
    }

    func exportStill() {
        let town = town(wallpaperTown)
        town.tick()
        do { try WallpaperController.exportStill(town) } catch {
            alert("배경화면 이미지를 설정하지 못했어요.\n\(error.localizedDescription)")
        }
    }

    private func alert(_ text: String) {
        let alert = NSAlert()
        alert.messageText = text
        alert.runModal()
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var mainWindow: NSWindow?
    private var started = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        AppModel.shared.openTown = { [weak self] in self?.showTown() }
        AppModel.shared.start()
        started = true
        showTown()
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        if started { AppModel.shared.capture.refreshPermission() }
    }

    // Wallpaper windows are always visible. Reopening the app from Finder or
    // Spotlight should still bring back the controls, even with a hidden icon.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showTown()
        return false
    }

    func showTown() {
        if mainWindow == nil {
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 980, height: 740),
                                  styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                  backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.title = "Sprout"
            window.contentView = NSHostingView(rootView: ContentView().environmentObject(AppModel.shared))
            window.collectionBehavior = .moveToActiveSpace
            window.center()
            mainWindow = window
        }
        NSApp.activate(ignoringOtherApps: true)
        if let mainWindow, mainWindow.isMiniaturized { mainWindow.deminiaturize(nil) }
        mainWindow?.makeKeyAndOrderFront(nil)
        mainWindow?.orderFrontRegardless()
        DispatchQueue.main.async { [weak self] in
            guard self?.mainWindow?.isVisible == true else { return }
            NSApp.activate(ignoringOtherApps: true)
        }
    }
}

@main
enum Main {
    @MainActor
    static func main() {
        let args = CommandLine.arguments
        guard let i = args.firstIndex(where: { ["--screenshots", "--record", "--record-edit", "--record-growth", "--record-captures"].contains($0) }) else {
            return SproutApp.main()
        }
        // Never fall through to the real app, which would open and save the user's own town.
        guard i + 1 < args.count else {
            print("usage: Sprout \(args[i]) <folder>")
            exit(2)
        }
        let dir = URL(fileURLWithPath: args[i + 1])
        do {
            switch args[i] {
            case "--record-growth": try Screenshots.growth(to: dir)
            case "--record-captures": try Screenshots.captures(to: dir)
            case "--record": try Screenshots.record(to: dir)
            case "--record-edit": try Screenshots.recordEdit(to: dir)
            default: try Screenshots.write(to: dir)
            }
        } catch {
            print(error)
            exit(1)
        }
    }
}

struct SproutApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = AppModel.shared

    var body: some Scene {
        MenuBarExtra("Sprout", systemImage: "house") {
            MenuContent(openTown: delegate.showTown).environmentObject(model)
        }
    }
}

struct MenuContent: View {
    @EnvironmentObject private var model: AppModel
    let openTown: () -> Void

    var body: some View {
        Button("마을 창 열기", action: openTown)
        Button("게임 창 열기") { model.play(model.wallpaperTown) }
        HelpMenu(town: model.town(model.wallpaperTown))
        if !model.needsTutorial && !model.trackingHands {
            Button(model.tracking ? ActivityConsent.more : "활동 감지 켜기…") { model.askToCount() }
        }
        Text(model.wallpaperStatus)
        Divider()
        CaptureMenu(capture: model.capture)
        Divider()
        WallpaperControls()
        if model.town(model.wallpaperTown).state.openLands.count > 1 {
            RegionPicker(town: model.town(model.wallpaperTown))
        }
        Divider()
        AppOptions()
    }
}

/// The residents' board as menu items, so the town can be helped without opening a window.
struct HelpMenu: View {
    @ObservedObject var town: TownModel

    var body: some View {
        let board = town.state.board
        Menu("마을 돕기 · 자재 \(board.materials)개") {
            Section("작은 손길") {
                ForEach(board.favors) { favor in Button(favor.text) { town.help(.tend(favor.id)) } }
            }
            Section("이웃의 부탁") {
                ForEach(board.wishes) { wish in
                    let state = wish.id == board.current ? "모으는 중 \(board.materials)/\(wish.cost)" : wish.crowded ? "빈자리가 없어요" : "먼저 들어주기, 자재 \(wish.cost)개"
                    Button("\(wish.who ?? ""): \(wish.text)  (\(state))") { town.help(.prefer(wish.id)) }.disabled(wish.crowded || wish.id == board.current)
                }
            }
        }
    }
}

struct CaptureMenu: View {
    @ObservedObject var capture: CaptureController

    var body: some View {
        ForEach(CaptureAction.allCases) { action in
            Button(action.title + (capture.hotkeys.shortcut(for: action).map { "  \($0.display)" } ?? "")) {
                capture.perform(action)
            }
        }
    }
}

struct WallpaperControls: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        Toggle("움직이는 배경화면", isOn: $model.wallpaperOn)
        Picker("배경화면에 보일 마을", selection: $model.wallpaperTown) {
            Text("예시 마을").tag(TownID.demo)
            Text("내 마을").tag(TownID.mine)
        }
        Toggle("배경화면 편집 모드", isOn: $model.editingWallpaper)
            .disabled(!model.wallpaperOn)
    }
}

struct AppOptions: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        Menu("마을 모습") {
            Picker("그림", selection: $model.scenery.art) {
                ForEach(Scenery.Art.allCases, id: \.self) { Text($0.displayName) }
            }
            Picker("계절", selection: $model.scenery.season) {
                ForEach(Scenery.Season.allCases, id: \.self) { Text($0.displayName) }
            }
            Picker("날씨", selection: $model.scenery.weather) {
                ForEach(Scenery.Weather.allCases, id: \.self) { Text($0.displayName) }
            }
            .disabled(model.scenery.season == .off)
        }
        Toggle("인구수만큼 주민 표시", isOn: $model.showEveryone)
        Toggle("배경화면에 부탁과 부탁판 보이기", isOn: $model.askingOnDesktop)
        Button("지금 모습을 배경화면 이미지로 설정") { model.exportStill() }
        Toggle("로그인 시 시작", isOn: $model.launchAtLogin)
        Divider()
        Button("Sprout 종료") { NSApp.terminate(nil) }
    }
}
