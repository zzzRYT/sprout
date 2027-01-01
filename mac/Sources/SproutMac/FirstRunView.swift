import SproutTown
import SwiftUI

struct FirstRunView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var town: TownModel
    /// The house is a present, so it is there at once; the picture takes this long to put it up.
    @State private var building = false
    private let gold = Color(red: 1, green: 0.84, blue: 0.46)
    private let ink = Color(red: 0.10, green: 0.13, blue: 0.23)

    var body: some View {
        VStack(spacing: 0) {
            TownCanvas(town: town, place: .lesson)
                .aspectRatio(1.6, contentMode: .fit)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Rectangle().fill(gold).frame(height: 3)
            HStack(spacing: 20) {
                cottage
                VStack(alignment: .leading, spacing: 7) {
                    if town.status.done > 0 {
                        if !building {
                            Text(say("컴퓨터를 쓰는 만큼 마을이 자라요")).font(.title2.bold())
                            Text(say("복사, 타자, 클릭, 스크롤처럼 늘 하던 일이 섞여 건물이 하나씩 올라가요. 많이 하는 일에 따라 마을의 모습이 달라져요."))
                            Text(say("활동 감지") + ": " + ActivityConsent.text).font(.callout).foregroundStyle(gold)
                        } else {
                            Text(say("첫 굴뚝집을 짓고 있어요")).font(.title2.bold())
                            Text(say("주민이 벽을 세우고 지붕을 올려요."))
                            Text(say("첫 집은 선물이에요.")).foregroundStyle(gold)
                        }
                    } else {
                        Text(say("내 마을에 첫 집을 지어 보세요")).font(.title2.bold())
                        Text(say("움직이는 배경화면을 켜고 굴뚝집 한 채를 지어요."))
                        Text(say("첫 집은 캡처하거나 권한을 줄 필요가 없어요.")).foregroundStyle(gold)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if town.status.done == 0 {
                    action(say("집 하나 만들기")) {
                        building = true
                        model.beginTutorial()
                        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { building = false }
                    }
                } else if !building {
                    VStack(spacing: 10) {
                        action(say("활동 감지 켜기")) { open(tracking: true) }
                        Button(say("켜지 않고 시작")) { open(tracking: false) }.buttonStyle(.plain).foregroundStyle(gold)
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

    private func open(tracking: Bool) {
        // Leaving it off here never switches off what was agreed to before.
        if tracking { model.track(true) }
        model.finishTutorial()
        model.show(.mine)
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
