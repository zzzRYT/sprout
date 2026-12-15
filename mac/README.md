# Sprout for Mac

개인용 macOS 앱이다. Finder에서 휴지통으로 버린 파일만큼 "내 마을"이 자라고, 마을을 움직이는 배경화면으로 띄운다. 기획: 통합 개정안 "내 마을"(§2.2 Mac 업종, §3 인정 한도, §4 생성 문법, §5 공사, 부록 깊이 줄).

```sh
swift test --package-path mac   # 생성기·규칙·분류·휴지통 관찰 단위 테스트
swift run --package-path mac    # 개발 실행 (메뉴 막대의 집 아이콘)
mac/scripts/bundle.sh           # mac/.build/Sprout.app (release, ad-hoc 서명)
open mac/.build/Sprout.app
```

- `Sources/SproutTown/` 플랫폼 공통 규칙: 업종 분류(`Kind.swift`), 외곽선 문법·시드·중복 없는 설계(`Grammar.swift`), 깊이별 픽셀 그림(`Art.swift`), 인정 한도·발주·공사 시계·이주(`Town.swift`), 장면 합성(`Scene.swift`), 휴지통 읽기 전용 관찰(`TrashObserver.swift`)
- 건물·배경 그림(`Art.swift`, `Scene.swift`)은 **임시 그림**이다. 중세 마을 아트는 별도 시안 작업에서 정하며, 앱은 `SceneRenderer.render`만 호출하므로 이 두 파일만 교체하면 된다.
- `Sources/SproutMac/` SwiftUI 창(내 마을·예시 마을·다운로드 검토), 메뉴 막대, 배경화면 창(`Wallpaper.swift`)

## 동작과 경계

- **배경화면 모드**: 메뉴 막대 › 움직이는 배경화면. 화면마다 테두리 없는 창을 바탕화면 레벨(데스크탑 아이콘 아래)에 띄우고 클릭은 통과시킨다. 모든 Space에 보이고 Mission Control·창 순환에서 빠진다. 창이 완전히 가려지면 멈추고, 저전력 모드에서는 30초마다, 동작 줄이기에서는 1초마다 정지 그림으로 갱신한다.
- **정지 이미지**: 메뉴 › 지금 모습을 배경화면 이미지로 설정. 화면별 실제 픽셀 크기 PNG를 `~/Library/Application Support/Sprout/Wallpapers/`에 쓰고 `NSWorkspace.setDesktopImageURL`로 지정한다.
- **내 마을 입력**: `~/.Trash`와 마운트된 볼륨의 `.Trashes/<uid>`를 FSEvents로 읽기 전용 관찰한다. 앱이 켜진 뒤 새로 들어온 일반 파일만 종류·크기로 세며 이름·경로는 저장하지 않는다. 폴더·패키지·링크와 시작 전부터 있던 항목, 되돌린 항목은 세지 않는다. 한 번의 이동(1초 묶음)이 정리 1회로 30개, 하루 60개까지 인정한다. 휴지통 목록을 읽으려면 전체 디스크 접근 권한이 필요하며, 없으면 안내 화면을 보여 주고 배경화면은 예시 마을을 쓴다.
- **예시 마을**: 고정 합성 키와 합성 입력만 쓰는 별도 저장소(`demo-town.json`).
- **다운로드 검토**: 직접 고른 폴더의 최상위 일반 파일 메타데이터(종류·크기·수정일)만 읽어 어떤 건물이 될지 보여 준다.
- 앱은 어떤 파일도 옮기거나 지우지 않는다. 분석·외부 전송 없음. 공사는 앱을 꺼도 실제 시간으로 이어지고, 다시 켜면 그동안의 준공과 이주를 순서대로 반영한다.
- 로그인 시 시작은 앱 번들(`bundle.sh`)로 실행할 때만 동작한다(`SMAppService.mainApp`).

## 로컬에서 배경화면 모드 확인

1. `mac/scripts/bundle.sh && open mac/.build/Sprout.app` 후 메뉴 막대의 집 아이콘 › 움직이는 배경화면을 켠다.
2. 다른 창을 치우면(⌘F3 데스크탑 보기) 모든 디스플레이의 배경에 마을이 보이고, 데스크탑 아이콘이 그 위에 남으며 클릭이 Finder로 통과한다. Space를 바꿔도 유지되고 Mission Control·⌘Tab에 나타나지 않는다.
3. 창 레벨 확인: Sprout 창이 `CGWindowLevelForKey(.desktopWindow)`(시스템 배경화면 바로 위, 데스크탑 아이콘 아래)에 디스플레이마다 하나씩 있다.
   `swift -e 'import CoreGraphics; for w in CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as! [[String: Any]] where w["kCGWindowOwnerName"] as? String == "Sprout" { print(w["kCGWindowLayer"]!, w["kCGWindowBounds"]!) }'`
4. 스크린샷: `screencapture -x desktop.png`. 실행하는 터미널에 시스템 설정 › 개인정보 보호 및 보안 › 화면 및 시스템 오디오 녹화 권한이 있어야 한다.
5. 저전력 모드에서는 30초마다, 동작 줄이기에서는 1초마다 정지 그림으로 갱신되므로 걷기·망치질 애니메이션은 둘 다 꺼진 상태에서 보인다.
