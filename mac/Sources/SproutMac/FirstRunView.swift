import SproutTown
import SwiftUI

struct TrashConnection: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        if model.trashAccess {
            Label("휴지통 연결됨", systemImage: "checkmark.circle.fill")
                .foregroundStyle(.green)
        } else {
            Button("전체 디스크 접근 열기") { model.openFullDiskAccessSettings() }
            Button("다시 확인") { model.checkTrashAccess() }
        }
    }
}

struct FirstRunView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    private let gold = Color(red: 1, green: 0.84, blue: 0.46)
    private let ink = Color(red: 0.10, green: 0.13, blue: 0.23)

    var body: some View {
        VStack(spacing: 0) {
            TownCanvas(town: town, preview: false, tutorial: true)
                .aspectRatio(1.6, contentMode: .fit)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Rectangle().fill(gold).frame(height: 3)
            HStack(spacing: 20) {
                cottage
                VStack(alignment: .leading, spacing: 7) {
                    if let first = town.state.buildings.first {
                        if first.done {
                            Text("다음 집은 파일 3개로 지어요").font(.title2.bold())
                            Text("Finder에서 필요 없는 파일을 휴지통으로 옮기면 돼요.")
                            if !model.trashAccess {
                                Text("전체 디스크 접근에서 Sprout을 켜면 자동으로 연결돼요.")
                                    .foregroundStyle(gold)
                            }
                            HStack { TrashConnection() }
                        } else {
                            Text("첫 굴뚝집을 짓고 있어요").font(.title2.bold())
                            Text("별빛을 따라 자재가 도착하면 주민이 집을 지어요.")
                            if first.isStarter == true {
                                Text("첫 집은 선물이에요. 모아 둔 자재는 그대로예요.").foregroundStyle(gold)
                            }
                        }
                    } else {
                        Text("내 마을에 첫 집을 지어 보세요").font(.title2.bold())
                        Text("움직이는 배경화면을 켜고 굴뚝집 한 채를 지어요.")
                        Text("첫 집은 파일을 버리거나 권한을 줄 필요가 없어요.").foregroundStyle(gold)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if town.state.buildings.isEmpty {
                    action("집 하나 만들기", perform: model.beginTutorial)
                } else if town.state.buildings.first?.done == true {
                    VStack(spacing: 10) {
                        Text("다음 굴뚝집  \(town.state.accepted % 3)/3").bold().foregroundStyle(gold)
                        action("마을 열기", perform: model.finishTutorial)
                    }
                }
            }
            .padding(.horizontal, 22)
            .frame(minHeight: 158)
            .foregroundStyle(.white)
            .environment(\.colorScheme, .dark)
        }
        .background(ink)
    }

    private func action(_ title: String, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            Text(title).font(.headline).foregroundStyle(ink)
                .frame(width: 134, height: 42)
                .background(gold)
                .shadow(color: .black.opacity(0.3), radius: 0, y: 4)
        }
        .buttonStyle(.plain)
        .keyboardShortcut(.defaultAction)
    }

    private var cottage: some View {
        Canvas { context, _ in
            let rows = [
                "          yy   ", "   y    yy     ", "  yyy    kk    ", "   y   k rr    ",
                "      krkrr    ", "     krrrk k   ", "    krrrrrk    ", "   krrrrrrrk   ",
                "  krrrrrrrrrk  ", " kkkkkkkkkkkkk ", "   kwwwwwwwk   ", "   kwkkwyywk   ",
                "   kwkkwyywk   ", "   kwkkwwwwk   ", "  kkkkkkkkkkk  "
            ]
            let colors: [Character: Color] = ["k": .black, "w": .white, "r": .orange, "y": gold]
            for (y, row) in rows.enumerated() {
                for (x, pixel) in row.enumerated() {
                    guard let color = colors[pixel] else { continue }
                    context.fill(Path(CGRect(x: 4*x, y: 4*y, width: 4, height: 4)), with: .color(color))
                }
            }
        }
        .frame(width: 60, height: 60)
        .accessibilityHidden(true)
    }
}
