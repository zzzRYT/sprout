# sprout
Sprout - iOS photo cleanup pixel garden (Expo)

iOS 전용 Expo 관리형 워크플로(CNG) 앱이다. Expo Go가 아닌 dev client 개발 빌드로 실행한다.

```sh
npm ci
npm run prebuild:ios   # ios/ 를 app.json, targets/, modules/ 에서 다시 생성
npm run ios            # 시뮬레이터 개발 빌드
npm run typecheck && npm run lint && npm run check:no-photo-deletion && npm test
```

- `modules/sprout-photo-status/` 로컬 Swift Expo Module (PhotoKit 읽기 전용)
- `src/garden/` Skia 픽셀 장면
- `targets/widget/` SwiftUI WidgetKit 확장 (`@bacons/apple-targets`)
- Firebase 프로젝트 `sprout-fa207`. 실제 `firebase/GoogleService-Info.plist` 는 커밋하지 않고, 없으면 `GoogleService-Info.placeholder.plist` 로 빌드된다
- OTA: Hot Updater + Cloudflare ([docs/ota.md](docs/ota.md))

PR의 시뮬레이터 As-is / To-be: [docs/pr-evidence.md](docs/pr-evidence.md) (`npm run evidence -- --publish`)

빌드·서명 검증 기록: [docs/m0e-build-verification.md](docs/m0e-build-verification.md)

## macOS 배경화면 마을 설치

1. [GitHub Releases](https://github.com/zzzRYT/sprout/releases)에서 **Sprout-macOS.zip**을 내려받아 압축을 풀고 Sprout.app을 응용 프로그램 폴더에 넣는다.
2. Sprout.app을 우클릭하고 **열기**를 선택한다. 차단되면 시스템 설정의 **개인정보 보호 및 보안**에서 앱 이름과 출처를 확인한 뒤 **그래도 열기**를 선택한다.
3. Finder에서 버린 파일을 집계하려면 **전체 디스크 접근**에서 Sprout을 허용한다. 임시 서명된 앱이므로 업데이트할 때마다 이전 항목을 제거하고 새 앱에 다시 권한을 부여한 뒤 재실행한다.

[첫 집 만들기와 배경화면 설정](mac/README.md)
