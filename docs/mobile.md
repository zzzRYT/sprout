# 모바일 앱 (일시 중단)

지금 제품은 macOS 배경화면에 사는 픽셀 마을이고, 이 Expo 앱은 일시 중단 상태다(D-018). 명령은 저장소 루트에서 실행한다.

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
- OTA: Hot Updater + Cloudflare ([ota.md](ota.md))

- PR의 시뮬레이터 As-is / To-be: [pr-evidence.md](pr-evidence.md) (`npm run evidence -- --publish`)
- 빌드 · 서명 검증 기록: [m0e-build-verification.md](m0e-build-verification.md)
