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
            Text(ActivityConsent.text + " 다른 앱에서 붙여넣었는지는 알 수 없어서, 복사한 뒤 처음 키보드를 쓴 때를 한 번으로 세요.")
        }
    }
}

struct TownCanvas: NSViewRepresentable {
    let town: TownModel
    var place = TownView.Place.window
    var memory: String?
    func makeNSView(context: Context) -> TownView { TownView(town, place: place, memory: memory) }
    func updateNSView(_ view: TownView, context: Context) { view.reschedule() }
}

struct TownTab: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    let isDemo: Bool
    @State private var result: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TownCanvas(town: town, memory: isDemo ? "demo" : "mine")
                .aspectRatio(1.55, contentMode: .fit)
                .frame(maxWidth: .infinity)
            HStack {
                Text(town.summary).font(.headline)
                if let news = town.latestNews { Text(news).font(.callout).foregroundStyle(.secondary) }
                Spacer()
                Button("큰 창으로 보기") { model.show(isDemo ? .demo : .mine) }
            }
            Text(isDemo ? "예시 마을은 내 화면과 연결되지 않아요. 지어낸 하루로만 자라요."
                        : "복사, 타자, 클릭, 스크롤, 화면 전환, 붙여넣기, 캡처, 휴식이 섞여 마을이 저절로 자라요. 여러 가지를 고루 할수록 빨리 자라고, 많이 하는 일에 따라 다른 건물이 들어서요. 땅이 차면 마을이 더 넓어져요. 캡처한 화면의 내용과 색은 집의 모습이 되고, 사진은 저장하지 않아요.")
                .foregroundStyle(.secondary)
            if !isDemo {
                HStack {
                    Toggle("활동 감지", isOn: Binding(get: { model.tracking }, set: {
                        if $0 { model.askingConsent = true } else { model.track(false) }
                    }))
                    if model.tracking && !model.trackingHands {
                        Button(ActivityConsent.more) { model.askingConsent = true }
                    }
                    Spacer()
                    CapturePermission(capture: model.capture)
                }
            }
            if isDemo {
                HStack {
                    Button("예시 하루 반영") {
                        let before = town.status.done
                        town.example()
                        result = "지어낸 하루 동안 건물 \(town.status.done - before)채가 올라갔어요."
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
    static let more = "타자 · 클릭 · 스크롤도 세기…"
    static let text = "컴퓨터 앞에 있던 시간과 쉰 시간, 키보드 · 클릭 · 스크롤을 쓴 시간, 복사 · 붙여넣기 · 앱 전환 횟수만 세어 이 Mac에 저장해요. 어떤 키를 눌렀는지, 무엇을 쓰고 복사했는지, 파일과 앱의 이름은 읽지 않아요. 언제든 끌 수 있어요."
}
