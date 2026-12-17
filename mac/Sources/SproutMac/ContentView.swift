import AppKit
import SproutTown
import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var model: AppModel
    @State var tab = 0
    var showTutorial = true

    var body: some View {
        VStack(spacing: 12) {
            if showTutorial && model.needsTutorial {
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
                    ReviewTab().tabItem { Text("다운로드 검토") }.tag(2)
                }
            }
        }
        .padding()
        .frame(minWidth: 700, minHeight: 520)
    }
}

struct TownCanvas: NSViewRepresentable {
    @ObservedObject var town: TownModel
    let preview: Bool
    var tutorial = false
    func makeNSView(context: Context) -> TownView { TownView(tutorial: tutorial) { [town] in town } }
    func updateNSView(_ view: TownView, context: Context) {
        view.showConstructionPreview(preview)
        view.reschedule()
    }
}

struct TownTab: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    let isDemo: Bool
    @State private var result: String?
    @State private var preview = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !preview {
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
            }
            TownCanvas(town: town, preview: preview)
                .aspectRatio(CGFloat(PixelEngine.width) / CGFloat(PixelEngine.height), contentMode: .fit)
                .frame(maxWidth: .infinity)
            HStack {
                Text(preview ? "황혼의 광장 · 사진관 공사 30배속" : town.summary).font(.headline)
                Spacer()
                if !preview { SpeedControls(town: town) }
            }
            Text(isDemo ? "예시 마을은 내 파일과 연결되지 않아요. 합성 입력으로만 자라요."
                        : "Finder에서 휴지통으로 버린 파일과 폴더만 종류와 크기로 세어 마을에 반영해요(폴더는 통째로 1개). Sprout은 파일을 옮기거나 지우지 않고, 이름·경로도 저장하지 않아요. 휴지통에서 되돌려도 지은 집은 그대로예요.")
                .foregroundStyle(.secondary)
            if !isDemo {
                HStack {
                    Text("다음 굴뚝집  \(town.state.accepted % 3)/3").bold()
                    if let result = model.lastTrashResult { Text(result) }
                    Spacer()
                    TrashConnection()
                }
                if !model.trashAccess {
                    Text("전체 디스크 접근에서 Sprout을 켜세요. 연결되면 그때부터 새로 버린 항목만 세어요.")
                        .foregroundStyle(.secondary)
                }
            }
            if isDemo {
                HStack {
                    Button(preview ? "예시 마을로 돌아가기" : "별빛 공사 보기") {
                        preview.toggle()
                        result = nil
                    }
                    Button("예시 정리 30개 반영") {
                        let n = town.accept(TownState.demoBatch)
                        result = "예시 \(n)개를 마을에 반영했어요."
                    }
                    .disabled(preview)
                    Button("예시 마을 처음부터") {
                        town.reset()
                        result = nil
                    }
                    .disabled(preview)
                    if let result { Text(result).foregroundStyle(.secondary) }
                }
            }
        }
    }
}

struct ReviewItem: Identifiable {
    let id: URL
    let name: String
    let kind: BuildingKind
    let size: Int64
    let modified: Date?

    var building: String { "\(kind.displayName) · \(Tier(bytes: size).label)" }
    var sizeText: String { ByteCountFormatter.string(fromByteCount: size, countStyle: .file) }
    var ageText: String {
        guard let modified else { return "날짜 미상" }
        return "\(max(0, Int(Date().timeIntervalSince(modified) / 86400)))일 전"
    }

    /// Top level of the chosen folder only; metadata only, no file contents, links or subfolders.
    static func scan(_ folder: URL) throws -> (items: [ReviewItem], skipped: Int) {
        let keys: [URLResourceKey] = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey, .contentTypeKey]
        let urls = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: keys,
                                                               options: [.skipsHiddenFiles, .skipsSubdirectoryDescendants, .skipsPackageDescendants])
        var skipped = 0
        let items = urls.compactMap { url -> ReviewItem? in
            guard let v = try? url.resourceValues(forKeys: Set(keys)), v.isRegularFile == true, v.isSymbolicLink != true else {
                skipped += 1
                return nil
            }
            let name = url.lastPathComponent
            return ReviewItem(id: url, name: name, kind: Classifier.kind(contentType: v.contentType, fileName: name),
                              size: Int64(v.fileSize ?? 0), modified: v.contentModificationDate)
        }
        return (items.sorted { ($0.modified ?? .distantPast) < ($1.modified ?? .distantPast) }, skipped)
    }
}

struct ReviewTab: View {
    @State private var folder: URL?
    @State private var items: [ReviewItem] = []
    @State private var skipped = 0
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Button("폴더 선택…", action: choose)
                Text(folder?.path ?? "다운로드 폴더를 직접 골라 주세요.").foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
            }
            Text("검토 전용 · 이름·종류·크기·날짜만 읽어요. 파일은 그대로 있어요. 오래된 순으로 보여요.")
                .foregroundStyle(.secondary)
            if let error { Text(error).foregroundStyle(.red) }
            Table(items) {
                TableColumn("이름", value: \.name)
                TableColumn("지어질 건물", value: \.building).width(140)
                TableColumn("크기", value: \.sizeText).width(90)
                TableColumn("수정", value: \.ageText).width(90)
            }
            if folder != nil {
                Text("파일 \(items.count)개 · 하위 폴더·링크 등 \(skipped)개는 건너뛰었어요.").foregroundStyle(.secondary)
            }
        }
    }

    private func choose() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.prompt = "검토"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        folder = url
        error = nil
        Task.detached {
            let result = Result { try ReviewItem.scan(url) }
            await MainActor.run {
                switch result {
                case let .success((items, skipped)):
                    self.items = items
                    self.skipped = skipped
                case let .failure(failure):
                    self.items = []
                    self.error = "폴더를 읽지 못했어요: \(failure.localizedDescription)"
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
