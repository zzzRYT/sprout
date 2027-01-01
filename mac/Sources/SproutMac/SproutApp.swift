import Sparkle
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

    let mine: TownModel
    let capture: CaptureController
    /// Separate store fed only with made-up days, never what the user does.
    let demo: TownModel
    @Published private(set) var needsTutorial: Bool

    init(support: URL = AppModel.supportDirectory, capture: CaptureController? = nil) {
        mine = TownModel(url: support.appendingPathComponent("village.json")) {
            // A town from before the quarters gives its houses to the new one. Its own file is left as it was.
            let old = OldTown(at: support.appendingPathComponent("town.json"))
            return Village(key: old?.key ?? Village.randomKey(), old: old)
        }
        self.capture = capture ?? CaptureController(support: support)
        let defaults = UserDefaults.standard, built = mine.status.done
        needsTutorial = built == 0 || built == 1 && !defaults.bool(forKey: "tutorialCompleted")
        wallpaperOn = defaults.object(forKey: "wallpaperOn") == nil ? built > 0 : defaults.bool(forKey: "wallpaperOn")
        demo = TownModel(url: support.appendingPathComponent("demo-village.json")) {
            let town = Village(key: Village.exampleKey)
            for _ in 0..<4 { town.example() }
            return town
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
    /// The season and weather of both towns. The town itself never changes with them.
    @Published var scenery = Scenery(
        season: Scenery.Season(rawValue: UserDefaults.standard.string(forKey: "townSeason") ?? "") ?? .calendar,
        weather: Scenery.Weather(rawValue: UserDefaults.standard.string(forKey: "townWeather") ?? "") ?? .auto
    ) {
        didSet {
            UserDefaults.standard.set(scenery.season.rawValue, forKey: "townSeason")
            UserDefaults.standard.set(scenery.weather.rawValue, forKey: "townWeather")
            mine.scenery = scenery
            demo.scenery = scenery
        }
    }

    @Published var language = Language.chosen {
        didSet {
            Language.choose(language)
            mine.speak()
            demo.speak()
            if let large { large.window.title = Self.title(large.id) }
        }
    }

    private lazy var wallpaper = WallpaperController { [unowned self] in town(wallpaperTown) }
    private var large: (window: NSWindow, id: TownID)?

    /// Opens the town in a window of its own, instead of only having it behind the icons.
    func show(_ id: TownID) {
        guard !needsTutorial || id == .demo else { return openTown() }
        if large?.id != id {
            let window = large?.window ?? NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1220, height: 800),
                                                   styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            if large == nil {
                window.isReleasedWhenClosed = false
                window.collectionBehavior = .fullScreenPrimary
                window.contentMinSize = NSSize(width: 800, height: 540)
                window.center()
            }
            window.title = Self.title(id)
            window.contentView = TownView(town(id), memory: id.rawValue + ".large")
            large = (window, id)
        }
        NSApp.activate(ignoringOtherApps: true)
        large?.window.makeKeyAndOrderFront(nil)
    }
    private static func title(_ id: TownID) -> String { id == .mine ? say("Sprout 마을") : say("Sprout 예시 마을") }
    /// Brings up the window with the settings and the first lesson.
    var openTown: () -> Void = {}
    /// Which page of that window is open.
    @Published var tab = Tab.mine
    enum Tab { case mine, demo, built, capture }
    func showBuilt() {
        tab = .built
        openTown()
    }
    func askToCount() {
        openTown()
        // A window opened just now cannot show a dialog until it is up.
        DispatchQueue.main.async { self.askingConsent = true }
    }

    /// Which building the picture of each capture flies to.
    private var sites: [Int: Int] = [:]

    private func captured(_ shot: CaptureFeatures) -> Int {
        guard let landing = mine.capture(shot) else { return 0 }
        sites = [landing.shot: landing.id]
        wallpaper.showFeedback(landing.now ? say("캡처  ·  {0} 모습으로 짓고 있어요", landing.name) : say("캡처  ·  다음에 {0} 모습의 집이 들어서요", landing.name))
        wallpaper.refresh()
        return landing.shot
    }

    private func settled(_ serial: Int, as shot: CaptureFeatures) {
        if mine.settle(shot: serial, as: shot) { wallpaper.refresh() }
    }

    var wallpaperStatus: String {
        guard wallpaperOn else { return say("배경화면 꺼짐") }
        return wallpaperTown == .mine ? say("내 마을 표시 중") : say("예시 마을 표시 중")
    }

    func beginTutorial() {
        guard needsTutorial, mine.status.done == 0 else { return }
        if wallpaperTown != .mine { wallpaperTown = .mine }
        if !wallpaperOn { wallpaperOn = true }
        mine.gift()
        wallpaper.refresh()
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
                alert(say("로그인 시 시작을 바꾸지 못했어요. 앱 번들(scripts/bundle.sh)로 실행했는지 확인해 주세요.") + "\n" + error.localizedDescription)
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
        for town in [mine, demo] {
            town.scenery = scenery
            town.journalOpen = UserDefaults.standard.bool(forKey: "journalOpen")
            town.journalToggled = { UserDefaults.standard.set($0, forKey: "journalOpen") }
        }
        mine.openHistory = { [weak self] in self?.showBuilt() }
        activities.enable(tracking, hands: trackingHands)
        capture.didCapture = { [weak self] in self?.mine.record([.capturing: 1]) }
        capture.onCapture = { [weak self] in self?.captured($0) ?? 0 }
        capture.landing = { [weak self] serial, screen in
            guard let self, self.wallpaperOn, self.wallpaperTown == .mine,
                  let building = self.sites[serial] else { return nil }
            return self.wallpaper.landing(building, on: screen)
        }
        capture.onSettle = { [weak self] in self?.settled($0, as: $1) }
        capture.notify = { [weak self] in self?.wallpaper.showFeedback($0) }
        capture.registerHotkeys()
        wallpaper.setEnabled(wallpaperOn)
    }

    func exportStill() {
        let town = town(wallpaperTown)
        do { try WallpaperController.exportStill(town) } catch {
            alert(say("배경화면 이미지를 설정하지 못했어요.") + "\n" + error.localizedDescription)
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
    private(set) var updater: SPUStandardUpdaterController? = Bundle.main.object(forInfoDictionaryKey: "SUFeedURL") == nil
        ? nil : SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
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
        Language.current = .preferred
        let args = CommandLine.arguments
        guard let i = args.firstIndex(where: { ["--screenshots", "--record-captures"].contains($0) }) else {
            return SproutApp.main()
        }
        // Never fall through to the real app, which would open and save the user's own town.
        guard i + 1 < args.count else {
            print("usage: Sprout \(args[i]) <folder>")
            exit(2)
        }
        let dir = URL(fileURLWithPath: args[i + 1])
        do {
            if args[i] == "--record-captures" { try Screenshots.captures(to: dir) } else { try Screenshots.write(to: dir) }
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
            MenuContent(updater: delegate.updater, openTown: delegate.showTown).environmentObject(model)
        }
    }
}

struct MenuContent: View {
    let updater: SPUStandardUpdaterController?
    @EnvironmentObject private var model: AppModel
    let openTown: () -> Void

    var body: some View {
        Button(say("마을 창 열기"), action: openTown)
        Button(say("큰 창으로 보기")) { model.show(model.wallpaperTown) }
        if !model.needsTutorial { Button(say("지은 건물 보기")) { model.showBuilt() } }
        if !model.needsTutorial && !model.trackingHands {
            Button(model.tracking ? ActivityConsent.more : say("활동 감지 켜기…")) { model.askToCount() }
        }
        Text(model.wallpaperStatus)
        Divider()
        CaptureMenu(capture: model.capture).id(Language.current)
        Divider()
        WallpaperControls()
        Divider()
        if let updater {
            Button(say("업데이트 확인…")) { updater.checkForUpdates(nil) }
        }
        AppOptions()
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
        Toggle(say("움직이는 배경화면"), isOn: $model.wallpaperOn)
        Picker(say("배경화면에 보일 마을"), selection: $model.wallpaperTown) {
            Text(say("예시 마을")).tag(TownID.demo)
            Text(say("내 마을")).tag(TownID.mine)
        }
        Toggle(say("배경화면 편집 모드"), isOn: $model.editingWallpaper)
            .disabled(!model.wallpaperOn)
    }
}

struct AppOptions: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        Menu(say("마을 모습")) {
            Picker(say("계절"), selection: $model.scenery.season) {
                ForEach(Scenery.Season.allCases, id: \.self) { Text($0.displayName) }
            }
            Picker(say("날씨"), selection: $model.scenery.weather) {
                ForEach(Scenery.Weather.allCases, id: \.self) { Text($0.displayName) }
            }
            .disabled(model.scenery.season == .off)
        }
        Button(say("지금 모습을 배경화면 이미지로 설정")) { model.exportStill() }
        Toggle(say("로그인 시 시작"), isOn: $model.launchAtLogin)
        Picker(say("언어 (Language)"), selection: $model.language) {
            Text(say("Mac 설정과 같게")).tag(Language?.none)
            ForEach(Language.allCases, id: \.self) { Text($0.name).tag(Language?.some($0)) }
        }
        Divider()
        Button(say("Sprout 종료")) { NSApp.terminate(nil) }
    }
}
