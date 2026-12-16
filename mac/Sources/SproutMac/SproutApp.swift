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

    /// Grows only from files the user moved to the Trash in Finder; starts as a plaza and one resident.
    let mine: TownModel
    /// Separate store with fixed synthetic input; never fed from real files.
    let demo: TownModel

    init(support: URL = AppModel.supportDirectory) {
        mine = TownModel(url: support.appendingPathComponent("town.json")) {
            TownState(key: TownState.randomKey(), now: Date())
        }
        demo = TownModel(url: support.appendingPathComponent("demo-town.json")) {
            TownState.demo(now: Date())
        }
    }

    private lazy var wallpaper = WallpaperController { [unowned self] in town(wallpaperShows) }

    @Published private(set) var trashAccess = false
    @Published private(set) var lastTrashResult: String?

    /// Each report is one cleanup (Trash changes followed by a quiet period); caps of 30 per cleanup and 60 per day apply.
    private lazy var trash = TrashObserver { [unowned self] items in
        MainActor.assumeIsolated {
            let n = mine.accept(items)
            lastTrashResult = "휴지통에 새로 들어온 항목 \(items.count)개 중 \(n)개를 마을에 반영했어요."
        }
    }

    /// Without Full Disk Access the Trash can't be read, so the wallpaper falls back to the example town.
    var wallpaperShows: TownID { trashAccess ? wallpaperTown : .demo }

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

    @Published var wallpaperOn = UserDefaults.standard.bool(forKey: "wallpaperOn") {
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
        checkTrashAccess()
        wallpaper.setEnabled(wallpaperOn)
    }

    func checkTrashAccess() {
        if editingWallpaper { editingWallpaper = false }
        trashAccess = trash.start()
    }

    func openFullDiskAccessSettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")!)
    }

    func exportStill() {
        let town = town(wallpaperShows)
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

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // Menu bar utility: no Dock icon or Cmd-Tab entry.
        NSApp.setActivationPolicy(.accessory)
        NSApp.activate(ignoringOtherApps: true)
        MainActor.assumeIsolated { AppModel.shared.start() }
    }
}

@main
enum Main {
    @MainActor
    static func main() {
        let args = CommandLine.arguments
        guard let i = args.firstIndex(where: { ["--screenshots", "--record", "--record-edit"].contains($0) }), i + 1 < args.count else {
            return SproutApp.main()
        }
        let dir = URL(fileURLWithPath: args[i + 1])
        do {
            switch args[i] {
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
        Window("Sprout", id: "main") {
            ContentView().environmentObject(model)
        }
        .defaultSize(width: 980, height: 700)

        MenuBarExtra("Sprout", systemImage: "house") {
            MenuContent().environmentObject(model)
        }
    }
}

struct MenuContent: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Button("마을 창 열기") {
            openWindow(id: "main")
            NSApp.activate(ignoringOtherApps: true)
        }
        Divider()
        Toggle("움직이는 배경화면", isOn: $model.wallpaperOn)
        Toggle("배경화면 편집 모드", isOn: $model.editingWallpaper)
            .disabled(!model.wallpaperOn)
        Picker("배경화면에 보일 마을", selection: $model.wallpaperTown) {
            Text("예시 마을").tag(TownID.demo)
            Text(model.trashAccess ? "내 마을" : "내 마을 (전체 디스크 접근 필요)").tag(TownID.mine)
        }
        Button("지금 모습을 배경화면 이미지로 설정") { model.exportStill() }
        Toggle("로그인 시 시작", isOn: $model.launchAtLogin)
        Divider()
        Button("Sprout 종료") { NSApp.terminate(nil) }
    }
}
