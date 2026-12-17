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

    /// The starter cottage is free. Further orders come from Finder cleanups.
    let mine: TownModel
    /// Separate store with fixed synthetic input; never fed from real files.
    let demo: TownModel
    @Published private(set) var needsTutorial: Bool

    init(support: URL = AppModel.supportDirectory) {
        mine = TownModel(url: support.appendingPathComponent("town.json")) {
            TownState(key: TownState.randomKey(), now: Date())
        }
        let first = mine.state.buildings.first
        needsTutorial = first == nil || (first?.isStarter == true && !UserDefaults.standard.bool(forKey: "tutorialCompleted"))
        let defaults = UserDefaults.standard
        wallpaperOn = defaults.object(forKey: "wallpaperOn") == nil ? first != nil : defaults.bool(forKey: "wallpaperOn")
        demo = TownModel(url: support.appendingPathComponent("demo-town.json")) {
            TownState.demo(now: Date())
        }
    }

    private lazy var wallpaper = WallpaperController { [unowned self] in town(wallpaperTown) }

    @Published private(set) var trashAccess = false
    @Published private(set) var lastTrashResult: String?

    private var accessTimer: Timer?

    private lazy var trash = TrashObserver(onChange: { [weak self] in
        MainActor.assumeIsolated { self?.wallpaper.showFeedback("휴지통 확인 중…") }
    }) { [weak self] items in
        MainActor.assumeIsolated { self?.received(items) }
    }

    private func received(_ items: [TownState.Item]) {
        let start = mine.state.accepted
        let n = mine.accept(items)
        let count = mine.state.accepted
        let cottages = count / 3 - start / 3
        let result = "+\(n)개" + (cottages > 0 ? "  ·  굴뚝집 \(cottages)채 발주" : "")
        lastTrashResult = result
        wallpaper.showFeedback("내 마을  ·  \(result)  ·  다음 굴뚝집 \(count % 3)/3")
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
        checkTrashAccess()
        wallpaper.setEnabled(wallpaperOn)
        refreshStarter()
        // A menu bar app may never become active again after System Settings.
        // Refresh the existing watch in place, keeping its pending move batch.
        accessTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.checkTrashAccess()
            }
        }
        accessTimer?.tolerance = 0.5
    }

    func checkTrashAccess() {
        let available = trash.refreshAccess()
        guard available != trashAccess else { return }
        trashAccess = available
        wallpaper.refresh()
        wallpaper.showFeedback(available ? "휴지통 연결됨  ·  다음 굴뚝집 \(mine.state.accepted % 3)/3" : "휴지통 접근 필요  ·  Sprout을 열어 확인하세요")
    }

    func openFullDiskAccessSettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")!)
    }

    func exportStill() {
        let town = town(wallpaperTown)
        town.tick()
        do { try WallpaperController.exportStill(town.state) } catch {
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
        AppModel.shared.start()
        started = true
        showTown()
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        if started { AppModel.shared.checkTrashAccess() }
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
        guard let i = args.firstIndex(where: { ["--screenshots", "--record", "--record-edit", "--record-growth"].contains($0) }), i + 1 < args.count else {
            return SproutApp.main()
        }
        let dir = URL(fileURLWithPath: args[i + 1])
        do {
            switch args[i] {
            case "--record-growth": try Screenshots.growth(to: dir)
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
        Text(model.wallpaperStatus)
        Divider()
        WallpaperControls()
        RegionPicker(town: model.town(model.wallpaperTown))
        Divider()
        AppOptions()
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
        Button("지금 모습을 배경화면 이미지로 설정") { model.exportStill() }
        Toggle("로그인 시 시작", isOn: $model.launchAtLogin)
        Divider()
        Button("Sprout 종료") { NSApp.terminate(nil) }
    }
}
