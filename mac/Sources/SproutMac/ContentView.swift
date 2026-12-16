import AppKit
import SproutTown
import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var model: AppModel
    @State var tab = 0

    var body: some View {
        TabView(selection: $tab) {
            TownTab(town: model.mine, isDemo: false).tabItem { Text("내 마을") }.tag(0)
            TownTab(town: model.demo, isDemo: true).tabItem { Text("예시 마을") }.tag(1)
            ReviewTab().tabItem { Text("다운로드 검토") }.tag(2)
        }
        .padding()
        .frame(minWidth: 700, minHeight: 520)
    }
}

struct TownCanvas: NSViewRepresentable {
    let town: TownModel
    let preview: Bool
    func makeNSView(context: Context) -> TownView { TownView { [town] in town } }
    func updateNSView(_ view: TownView, context: Context) { view.showConstructionPreview(preview) }
}

struct TownTab: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    let isDemo: Bool
    @State private var result: String?
    @State private var preview = false

    var body: some View {
        if !isDemo && !model.trashAccess { AccessGuide() } else { townView }
    }

    private var townView: some View {
        VStack(alignment: .leading, spacing: 10) {
            TownCanvas(town: town, preview: preview)
                .aspectRatio(CGFloat(PixelEngine.width) / CGFloat(PixelEngine.height), contentMode: .fit)
                .frame(maxWidth: .infinity)
            Text(preview ? "황혼의 광장 · 사진관 공사 30배속" : town.summary).font(.headline)
            Text(isDemo ? "예시 마을은 내 파일과 연결되지 않아요. 합성 입력으로만 자라요."
                        : "Finder에서 휴지통으로 버린 파일과 폴더만 종류와 크기로 세어 마을에 반영해요(폴더는 통째로 1개). Sprout은 파일을 옮기거나 지우지 않고, 이름·경로도 저장하지 않아요. 휴지통에서 되돌려도 지은 집은 그대로예요.")
                .foregroundStyle(.secondary)
            if !isDemo, let result = model.lastTrashResult { Text(result).foregroundStyle(.secondary) }
            if isDemo {
                HStack {
                    Button(preview ? "예시 마을로 돌아가기" : "별빛 공사 보기") {
                        preview.toggle()
                        result = nil
                    }
                    Button("예시 정리 30개 반영") {
                        let n = town.accept(TownState.demoBatch)
                        result = n == 0 ? "오늘 예시 한도 60개에 도달해서 반영된 항목이 없어요." : "예시 \(n)개를 마을에 반영했어요."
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

struct AccessGuide: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("휴지통을 읽으려면 전체 디스크 접근 권한이 필요해요").font(.title2.bold())
            Text("내 마을은 Finder에서 휴지통으로 버린 파일·폴더의 종류와 크기만 세어 자라요. macOS는 휴지통 목록을 보호하기 때문에 권한이 있어야 읽을 수 있어요. Sprout은 파일을 옮기거나 지우지 않아요.")
            Text("1. 시스템 설정 › 개인정보 보호 및 보안 › 전체 디스크 접근을 열어요.\n2. Sprout(터미널에서 실행했다면 그 터미널 앱)을 켜요.\n3. 아래 [다시 확인]을 눌러요.")
            Text("권한이 없는 동안 배경화면은 예시 마을을 보여 줘요.").foregroundStyle(.secondary)
            HStack {
                Button("시스템 설정 열기") { model.openFullDiskAccessSettings() }
                Button("다시 확인") { model.checkTrashAccess() }
            }
            Spacer()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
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
