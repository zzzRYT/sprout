import AppKit
import SproutTown
import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var model: AppModel
    @State private var tab = 0

    var body: some View {
        VStack(spacing: 12) {
            if model.needsTutorial {
                FirstRunView(town: model.mine)
            } else {
                HStack(spacing: 18) {
                    WallpaperControls()
                    Spacer()
                    Menu("설정") { AppOptions() }
                        .fixedSize()
                }
                HStack {
                    Label(model.wallpaperStatus, systemImage: "desktopcomputer")
                    Spacer()
                    Text("창을 닫아도 계속 실행돼요. Sprout을 다시 열면 이 창이 나타나요.")
                }
                .font(.callout).foregroundStyle(.secondary)
                TabView(selection: $tab) {
                    TownTab(town: model.mine, isDemo: false).tabItem { Text("내 마을") }.tag(0)
                    TownTab(town: model.demo, isDemo: true).tabItem { Text("예시 마을") }.tag(1)
                    CaptureTab(capture: model.capture, history: model.capture.history).tabItem { Text("캡처") }.tag(2)
                }
            }
        }
        .padding()
        .frame(minWidth: 700, minHeight: 520)
        // On the whole window, so the menu bar can ask whichever tab is open.
        .confirmationDialog("컴퓨터를 쓰는 만큼 마을이 자라게 할까요?", isPresented: $model.askingConsent) {
            Button("활동 감지 켜기") { model.track(true) }
            Button("취소", role: .cancel) {}
        } message: {
            Text(ActivityConsent.text + " 휴지통은 전체 디스크 접근을 허용했을 때만 세고, 항목 하나마다 주민이 한 명 이사 와요. 다른 앱에서 붙여넣은 횟수는 알 수 없어요.")
        }
    }
}

struct TownCanvas: NSViewRepresentable {
    @ObservedObject var town: TownModel
    var tutorial = false
    var game = false
    var openGame: (() -> Void)?
    func makeNSView(context: Context) -> TownView { TownView(tutorial: tutorial, game: game, openGame: openGame) { [town] in town } }
    func updateNSView(_ view: TownView, context: Context) { view.reschedule() }
}

/// The town as a game of its own: the same picture, papers and rules as the wallpaper, filling a window or the screen.
struct GameView: View {
    @ObservedObject var town: TownModel

    var body: some View {
        TownCanvas(town: town, game: true)
            .overlay(alignment: .bottomTrailing) {
                SpeedControls(town: town).padding(8).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 8)).padding(10)
            }
            .frame(minWidth: 760, minHeight: 540)
    }
}

struct TownTab: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    let isDemo: Bool
    @State private var result: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                if town.state.openLands.count > 1 {
                    RegionPicker(town: town).frame(width: 162)
                }
                Text(town.landNews).font(.callout).foregroundStyle(.secondary)
                Spacer(minLength: 0)
                let landmarks = town.state.monuments.filter { $0.land == town.state.land && $0.demolition == nil }
                if !landmarks.isEmpty {
                    Menu("랜드마크 \(landmarks.count)") {
                        ForEach(landmarks, id: \.serial) { lm in
                            Text(lm.name + (lm.end > town.state.clock ? " · 공사 중" : ""))
                        }
                    }.fixedSize()
                }
            }
            TownCanvas(town: town, openGame: { model.play(isDemo ? .demo : .mine) })
                .aspectRatio(CGFloat(PixelEngine.width) / CGFloat(PixelEngine.height), contentMode: .fit)
                .frame(maxWidth: .infinity)
            HStack {
                Text(town.summary).font(.headline)
                Spacer()
                Button("게임 창으로 열기") { model.play(isDemo ? .demo : .mine) }
                SpeedControls(town: town)
            }
            Text(isDemo ? "예시 마을은 내 화면과 연결되지 않아요. 지어낸 캡처로만 자라요."
                        : "컴퓨터를 쓰는 만큼 자재가 모이고, 자재가 차면 주민이 알아서 지어요. 많이 하는 일에 따라 마을의 모습이 달라져요. 글을 많이 쓰면 공방이, 많이 읽으면 서점이 늘어요. 빈자리가 있으면 캡처할 때도 자재 1개로 한 채를 지어요. 캡처에 담긴 내용과 색·크기·위치로 건물이 정해지고, 사진은 저장하지 않아요.")
                .foregroundStyle(.secondary)
            if !isDemo {
                HStack {
                    Toggle("활동 감지", isOn: Binding(get: { model.tracking }, set: {
                        if $0 { model.askingConsent = true } else { model.track(false) }
                    }))
                    if model.tracking && !model.trackingHands {
                        Button(ActivityConsent.more) { model.askingConsent = true }
                    }
                    if model.tracking && town.trashUnavailable {
                        Button("휴지통 집계 꺼짐 · 전체 디스크 접근 열기") {
                            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")!)
                        }
                        .buttonStyle(.link)
                    }
                    Text("지금까지 캡처  \(town.state.accepted)번").bold()
                    Spacer()
                    CapturePermission(capture: model.capture)
                }
            }
            if isDemo {
                HStack {
                    Button("예시 캡처 10장 반영") {
                        town.capture(TownState.demoShots)
                        result = "지어낸 캡처 \(TownState.demoShots.count)장을 마을에 반영했어요."
                    }
                    Button("예시 마을 처음부터") {
                        town.reset()
                        result = nil
                    }
                    if let result { Text(result).foregroundStyle(.secondary) }
                }
            }
        }
    }
}

/// What is counted and what never is, before anything is.
enum ActivityConsent {
    /// For whoever agreed before typing, clicks and scrolling were counted.
    static let more = "쓰기 · 누르기 · 읽기도 세기…"
    static let text = "컴퓨터 앞에 있던 시간과 쉰 시간, 키보드 · 클릭 · 스크롤을 쓴 시간, 캡처 · 복사 · 앱 전환 횟수, 휴지통에 늘어난 항목 수만 세어 이 Mac에 저장해요. 어떤 키를 눌렀는지, 무엇을 쓰고 복사했는지, 파일과 앱의 이름은 읽지 않아요. 언제든 끌 수 있어요."
}

struct RegionPicker: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel

    var body: some View {
        Picker("지역", selection: Binding(get: { town.state.land }, set: { land in
            if model.town(model.wallpaperTown) === town { model.editingWallpaper = false }
            town.visit(land)
        })) {
            ForEach(Land.allCases, id: \.self) { region in
                let locked = !town.state.openLands.contains(region)
                Text(region.title + (locked ? " · 잠김" : "")).tag(region).disabled(locked)
            }
        }
    }
}
