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
    }
}

struct TownCanvas: NSViewRepresentable {
    @ObservedObject var town: TownModel
    var tutorial = false
    func makeNSView(context: Context) -> TownView { TownView(tutorial: tutorial) { [town] in town } }
    func updateNSView(_ view: TownView, context: Context) { view.reschedule() }
}

struct TownTab: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    let isDemo: Bool
    @State private var result: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                RegionPicker(town: town)
                    .frame(width: 162)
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
            TownCanvas(town: town)
                .aspectRatio(CGFloat(PixelEngine.width) / CGFloat(PixelEngine.height), contentMode: .fit)
                .frame(maxWidth: .infinity)
            HStack {
                Text(town.summary).font(.headline)
                Spacer()
                SpeedControls(town: town)
            }
            Text(isDemo ? "예시 마을은 내 화면과 연결되지 않아요. 지어낸 캡처로만 자라요."
                        : "화면을 캡처할 때마다 건물 한 채를 바로 짓기 시작해요. 캡처에 담긴 내용과 색·크기·위치로 건물이 정해져요. 마을에는 이 값만 남고 사진은 저장하지 않아요.")
                .foregroundStyle(.secondary)
            if !isDemo {
                HStack {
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
