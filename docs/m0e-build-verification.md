# M0-E 빌드·서명 검증 기록

2026-12-14 KST · 기준 기획서: 4차 기획서(Expo 전환) §1·§6·§7·§9 M0-E

사진을 변경하지 않는 상태에서 아래 네 가지가 한 앱에 공존하고, 시뮬레이터 개발 빌드(Debug)와 Release 아카이브에서 모두 빌드되는지 확인했다.

| 구성 | 위치 | 결과 |
|---|---|---|
| 로컬 Swift Expo Module (PhotoKit 읽기 전용) | `modules/sprout-photo-status/` | 빌드·실행 통과. `PHPhotoLibrary.authorizationStatus(for: .readWrite)`만 읽고(권한 요청 없음) App Group 컨테이너 유무를 확인한다. 변경·삭제 API 호출 없음 |
| Skia 예시 픽셀 장면 (정수배 최근접) | `src/garden/` | 16×16 장면을 `FilterMode.Nearest`·`MipmapMode.None`, 물리 픽셀 기준 정수 배율·정수 원점으로 그림. 시뮬레이터 화면에서 66배 블록 확인 |
| SwiftUI WidgetKit 확장 + App Group | `targets/widget/`, `app.json` `ios.entitlements` | `@bacons/apple-targets`가 `SproutWidget` 타깃 생성. `systemSmall`·`accessoryCircular`·`accessoryRectangular`, 타임라인 `.never`. 시뮬레이터 pluginkit에 `com.jinjinstar.sprout.widget` 등록 확인 |
| RNFirebase app/analytics (비IDFA, 자동 수집 끔) | `app.json` plugins, `firebase.json`, `firebase/` | SPM + 동적 프레임워크로 링크. 실행 로그 `Analytics collection disabled` |

## 버전과 환경

- `expo` 58.1.3, React 19.3.0, React Native 0.88.2, `@shopify/react-native-skia` 2.14.0, `@bacons/apple-targets` 5.0.0, `@react-native-firebase/app`·`analytics` 27.2.0, `expo-build-properties` ~58.0.12, `expo-dev-client` ~58.0.23 (`package-lock.json`으로 고정)
- SPM 해석 결과: Firebase 13.1.1, GoogleAppMeasurement 13.0.1
- Xcode 27.2 (27B52), CocoaPods 1.17.0, Node 22.23.4, 시뮬레이터 iOS 26.5 (iPhone 17 Pro)
- 앱 `com.jinjinstar.sprout`, 위젯 `com.jinjinstar.sprout.widget`, App Group `group.com.jinjinstar.sprout`, 팀 `43ZASDF2J7`, 배포 하한 iOS 16.4

## Firebase 자격증명

Firebase 프로젝트 `sprout-fa207`(이름 sprout, 콘솔 https://console.firebase.google.com/project/sprout-fa207)를 소유자 개인 Google 계정으로 만들고 iOS 앱 `com.jinjinstar.sprout`을 등록했다. Spark(무료) 요금제다. 연결된 Google 애널리틱스 계정의 데이터 공유 설정 네 가지는 모두 꺼져 있고, Google 신호 데이터는 사용하지 않으며, Google Ads 연결은 없다. 속성의 "세부 위치 및 기기 데이터 수집"은 운영자가 끄고 다시 불러와 꺼진 상태를 확인했다.

저장소가 public이라 실제 `GoogleService-Info.plist`는 커밋하지 않는다(`.gitignore`). `app.config.ts`가 다음 순서로 고른다. EAS의 파일 환경 변수 `GOOGLE_SERVICES_PLIST` → 로컬 `firebase/GoogleService-Info.plist` → 커밋된 `firebase/GoogleService-Info.placeholder.plist`(`PROJECT_ID=sprout-placeholder`, 링크만 되고 아무것도 보내지 않는다). 실제 plist로 prebuild·Release 빌드했을 때 앱 번들에 그 파일이 들어갔고, 빌드된 `Info.plist`의 `FIREBASE_ANALYTICS_COLLECTION_ENABLED`는 `NO`, 실행 로그는 `Analytics collection disabled`였다.

## prebuild 전후 비교

설정 원본(`app.json`, `targets/widget/expo-target.config.js`) → `npx expo prebuild -p ios --clean` 결과를 비교했고, 같은 명령을 두 번 실행한 두 결과의 entitlements·서명 설정·타깃 목록·Podfile 플래그·EAS 확장 선언을 `diff -r`로 비교했다. **두 번의 clean prebuild 결과는 완전히 같았다.** 타깃·권한·서명 설정의 중복이나 누락은 없었다.

### Entitlements

| | 설정 원본 | 생성 파일 | 생성 내용 |
|---|---|---|---|
| 앱 `Sprout` | `app.json` `ios.entitlements` | `ios/Sprout/Sprout.entitlements` | `com.apple.security.application-groups = [group.com.jinjinstar.sprout]` |
| 위젯 `SproutWidget` | `expo-target.config.js` (앱 값을 그대로 참조) | `ios/.targets/SproutWidget/generated.entitlements` | 앱과 같음 |

### 서명 빌드 설정 (Debug·Release 동일)

| 설정 | `Sprout` | `SproutWidget` |
|---|---|---|
| `DEVELOPMENT_TEAM` | 43ZASDF2J7 | 43ZASDF2J7 |
| `CODE_SIGN_STYLE` | 기본값(Automatic) | Automatic |
| `CODE_SIGN_ENTITLEMENTS` | `Sprout/Sprout.entitlements` | `.targets/SproutWidget/generated.entitlements` |
| `PRODUCT_BUNDLE_IDENTIFIER` | com.jinjinstar.sprout | com.jinjinstar.sprout.widget |
| `IPHONEOS_DEPLOYMENT_TARGET` | 16.4 | 16.4 |
| `TARGETED_DEVICE_FAMILY` | 1 | 1,2 (플러그인 기본값, 앱이 iPhone 전용이라 영향 없음) |
| `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` | 0.1.0 / 1 | 0.1.0 / 1 |

### EAS 확장 선언

`npx expo config --type public`의 `extra.eas.build.experimental.ios.appExtensions`는 플러그인이 자동으로 채운다. 그래서 `app.json`에는 따로 선언하지 않았다.

```json
[{ "targetName": "SproutWidget", "bundleIdentifier": "com.jinjinstar.sprout.widget",
   "entitlements": { "com.apple.security.application-groups": ["group.com.jinjinstar.sprout"] } }]
```

## 빌드 결과

| 빌드 | 명령 요약 | 결과 |
|---|---|---|
| 시뮬레이터 Debug (개발 빌드, dev client) | `xcodebuild -scheme Sprout -configuration Debug -sdk iphonesimulator build` | BUILD SUCCEEDED |
| Release 아카이브 (기기) | `xcodebuild archive -scheme Sprout -configuration Release -destination generic/platform=iOS -allowProvisioningUpdates` | ARCHIVE SUCCEEDED |
| 시뮬레이터 Release + 실행 | 같은 Release 구성을 시뮬레이터에 설치·실행 | 정상 실행. 픽셀 장면, `사진 권한: notDetermined`, `App Group: 사용 가능` 표시(진단 문구는 이후 `__DEV__` 빌드에서만 보이게 바꿨다) |

### 아카이브 서명 검사 (`codesign -dvv`, `embedded.mobileprovision`)

| | `Sprout.app` | `SproutWidget.appex` |
|---|---|---|
| TeamIdentifier | 43ZASDF2J7 | 43ZASDF2J7 |
| 서명 인증서 | Apple Development (팀 43ZASDF2J7) | 같음 |
| 내장 프로파일 | iOS Team Provisioning Profile: com.jinjinstar.sprout (팀 43ZASDF2J7) | iOS Team Provisioning Profile: com.jinjinstar.sprout.widget (팀 43ZASDF2J7) |
| 서명된 App Group | group.com.jinjinstar.sprout | group.com.jinjinstar.sprout |
| 버전 / 빌드 번호 | 0.1.0 / 1 | 0.1.0 / 1 |
| `codesign --verify --deep --strict` | 통과 | 통과 |

금지 팀 `33BCJJ2228`은 어떤 서명이나 프로파일에도 쓰이지 않았다. Xcode 자동 서명(`-allowProvisioningUpdates`)이 팀 43ZASDF2J7에 위 두 App ID와 App Group을 등록하고 개발 프로파일을 만들었다.

## 비IDFA·수집 비활성 검증

- Podfile에 `$RNFirebaseAnalyticsWithoutAdIdSupport = true`가 생성되고 `ios.useFrameworks = dynamic`이 적용된다. `disableSPM`은 쓰지 않았다.
- RNFBAnalytics 링크 목록에는 `FirebaseAnalyticsCoreTarget`과 `GoogleAppMeasurementCoreTarget`만 있다. IdentitySupport와 OnDeviceConversion 구현은 링크되지 않았다. 바이너리에는 `ODCConversionService` 프로토콜 선언만 남아 있다.
- 앱과 모든 내장 프레임워크에서 `otool -L` 결과 AdSupport·AppTrackingTransparency 링크가 없고 `ASIdentifierManager` 심볼도 없다.
- 위젯 확장은 WidgetKit·SwiftUI 등 시스템 프레임워크만 링크한다. RN·Firebase·Photos는 링크하지 않는다.
- 빌드된 앱 Info.plist(아카이브 포함) 값:
  `FIREBASE_ANALYTICS_COLLECTION_ENABLED=NO`, `GOOGLE_ANALYTICS_IDFV_COLLECTION_ENABLED=NO`, `GOOGLE_ANALYTICS_DEFAULT_ALLOW_{ANALYTICS_STORAGE,AD_STORAGE,AD_USER_DATA,AD_PERSONALIZATION_SIGNALS}=NO`, `FirebaseAutomaticScreenReportingEnabled=NO`, `GOOGLE_ANALYTICS_REGISTRATION_WITH_AD_NETWORK_ENABLED=NO`. `analytics_collection_deactivated`는 선택 동의 빌드 원칙에 따라 쓰지 않았다.

### 동의 전 Firebase 요청 차단

이전에는 RNFirebase app 플러그인이 `AppDelegate.swift`에 `FirebaseApp.configure()`를 넣어, 실행 직후 FirebaseInstallations가 `firebaseinstallations.googleapis.com`에 등록 요청을 보냈다. 이를 막으려고 `plugins/withoutFirebaseAppDelegate.js` 로컬 설정 플러그인을 추가했다. `app.json`에서 `@react-native-firebase/app`보다 먼저 나열돼, RNFirebase가 넣은 블록과 `import FirebaseCore`를 제거한다. RNFirebase 링크(app·analytics, 비IDFA)와 GoogleService plist 번들링은 그대로 둔다.

- 검증: `expo prebuild -p ios --clean` 후 `AppDelegate.swift`에 `FirebaseApp.configure`·`FirebaseCore`·`@generated`가 없음을 확인했다.
- 검증: `xcodebuild -configuration Release -sdk iphonesimulator` 빌드 성공. 기존 `com.jinjinstar.sprout`을 지우고 새로 설치한 뒤 `xcrun simctl spawn <udid> log stream`(Sprout 프로세스 + googleapis·firebaseinstallations 필터)으로 콜드 런치 30초를 기록했다. 동의 전 콜드 런치의 `googleapis`·`firebaseinstallations` 네트워크 요청은 0건이고 Firebase 관련 로그도 없었다(결과: 0건). 앱은 정상 기동해 픽셀 장면을 그렸다.
- 아직 없는 것: 동의 후 configure 경로. 현재 빌드는 Firebase를 아예 configure하지 않는다. 동의 경로는 M5에서 정한다. 네이티브 `FirebaseApp.configure()`를 호출하려면 plist 옵션을 어디서 얻을지와 FirebaseCore를 연결할 모듈을 정해야 하기 때문이다.

## 삭제 차단

- 사진 삭제·변경 코드는 없다. `expo-media-library`도 설치하지 않았다.
- `npm run check:no-photo-deletion`(`scripts/check-no-photo-deletion.mjs`)이 저장소의 모든 TS·JS·Swift·ObjC·C/C++ 소스(`node_modules/`, 점으로 시작하는 폴더, 루트의 생성 폴더 `ios/`·`android/`·`build/`·`dist/`·`web-build/`, 스크립트 자신은 제외)에서 `PHAssetChangeRequest`, `performChanges`, `deleteAssets`, `expo-media-library`, `.delete(` 참조를 찾으면 실패한다. CI에서도 같은 명령을 돌린다. 정적 가드이며 동작 테스트가 아니다. 실제 삭제 경로가 생기는 M1에 동작 기반 모킹 테스트를 추가한다.
- §9 M0-E의 “공유 보관함 제외·iCloud 초과 사전 판별 근거 조사”는 이번 작업에서 하지 않았다. 4차 기획서 §3은 공개 API만으로는 iCloud 초과·즉시 영구 삭제를 사전에 판별할 신호가 없다고 결론냈고, 캡틴은 §10에서 “판별할 수 없으면 삭제는 차단한다”를 승인했다. 따라서 삭제는 계속 차단 상태다.

## 검증하지 않은 것

- **배포용 서명 내보내기**: 키체인에 팀 43ZASDF2J7의 Apple Distribution 인증서가 없다. 그래서 아카이브는 개발 서명(`get-task-allow=true`)이며, App Store/Ad Hoc 내보내기와 EAS Build 서명은 실행하지 않았다.
- **실기 설치**: 시뮬레이터 실행으로 공존을 확인했으므로 Sprout 전용 iPhone 11 설치는 하지 않았다. 위젯의 홈·잠금 화면 배치, 잠금 상태 파일 접근도 실기에서 보지 않았다(M4).
- **Firebase 이벤트 전송과 동의·철회 흐름**: 범위 밖이다(M5).

## 재현

```sh
npm ci
npx expo prebuild -p ios --clean
xcodebuild -workspace ios/Sprout.xcworkspace -scheme Sprout -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build
xcodebuild archive -workspace ios/Sprout.xcworkspace -scheme Sprout -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/Sprout.xcarchive -allowProvisioningUpdates
codesign -dvv build/Sprout.xcarchive/Products/Applications/Sprout.app
codesign -dvv build/Sprout.xcarchive/Products/Applications/Sprout.app/PlugIns/SproutWidget.appex
```

`ios/`는 CNG 산출물이라 저장소에 넣지 않는다. 네이티브 변경은 `app.json`, `targets/`, `modules/`에서만 한다.
