# OTA 업데이트 (Hot Updater + Cloudflare)

Sprout의 JS·에셋 업데이트는 [Hot Updater](https://hot-updater.dev) 1.1.8로 Cloudflare에서 받는다. 구조와 버전은 Aroom(`couple-app/apps/mobile`)과 같고, 리소스는 Sprout 전용으로 새로 만들었다. Aroom의 버킷·D1·Worker는 쓰지 않는다.

## 구성

- 서버: Cloudflare Worker `sprout-hot-updater` (`https://sprout-hot-updater.jinjinstar3.workers.dev`), D1 `sprout-ota`, 비공개 R2 버킷 `sprout-ota`(APAC). Aroom과 같은 Cloudflare 계정의 무료 플랜 안에서 돈다. 유료 기능은 켜지 않았다.
- 패키지: 앱에 `@hot-updater/react-native`, CLI용으로 `hot-updater`·`@hot-updater/expo`·`@hot-updater/cloudflare`. 넷 모두 1.1.8로 고정했고 함께 올린다.
- 클라이언트: `src/ota.ts`. 콜드 스타트마다 한 번 확인하고, 백그라운드로 받은 번들은 다음 실행부터 적용된다. `--force-update`로 배포한 번들만 받자마자 다시 로드한다. Debug(Metro) 빌드와 클라이언트 키가 없는 빌드는 확인하지 않는다.
- 플러그인: `hot-updater.config.ts`와 Worker 모두 `apiKeys()`만 쓴다. 앱은 Insights 데이터를 보내지 않고, 분석 동의 전 수집 표면을 늘리지 않으려고 `insights`·`remoteConfig`는 설정에서 뺐다. Worker는 운영자가 Sprout 전용으로 `apiKeys()`만 넣어 다시 배포했다(버전 `60641fa9-057c-46b2-82f1-bf8ff408efce`, `/version` 1.1.8·세대 1, `doctor --scope infrastructure` 통과). Aroom 리소스는 건드리지 않았다.
- 채널: 빌드마다 네이티브 기본 채널이 박힌다. `HOT_UPDATER_CHANNEL`을 주지 않으면 `production`이다. 미리보기 빌드는 `HOT_UPDATER_CHANNEL=preview`로 prebuild한다. 채널을 바꾸려면 새 빌드가 필요하다.
- 업데이트 전략: `fingerprint`. 저장소의 `fingerprint.json`이 iOS 해시를 담고, 해시가 같은 빌드만 번들을 받는다. 네이티브 의존성이 바뀌면 `npx hot-updater fingerprint create`로 다시 만들어 커밋하고 새 바이너리를 낸 뒤에 배포한다.
- Expo 연결: `@hot-updater/expo` 설정 플러그인이 prebuild 때 `AppDelegate.swift`의 번들 URL을 `HotUpdater.bundleURL()`로 바꾸고 `Info.plist`에 `HOT_UPDATER_CHANNEL`을 쓴다. `expo-updates`는 넣지 않는다(번들 URL을 둘이 같이 쥘 수 없다).

## 비밀값

저장소는 public이라 비밀값과 계정 식별자는 커밋하지 않는다.

| 파일 (gitignore) | 내용 |
|---|---|
| `.env.hotupdater` | `HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID`, R2 버킷·D1 이름과 ID, Worker 이름, `HOT_UPDATER_CLOUDFLARE_API_TOKEN`(계정 API 토큰 `sprout-ota-d1`, D1 Write), `HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID`·`..._SECRET_ACCESS_KEY`(R2 토큰 `sprout-ota-r2`, `sprout-ota` 버킷 개체 읽기·쓰기만), `HOT_UPDATER_API_KEY` |
| `.env.local` | `EXPO_PUBLIC_HOT_UPDATER_API_KEY` (앱이 `x-api-key`로 보내는 클라이언트 키. Release 번들에 인라인된다) |

`EXPO_PUBLIC_HOT_UPDATER_API_KEY`는 공개 클라이언트 키다. Release 번들에 인라인되므로 누구나 꺼낼 수 있고, 카탈로그 접근만 막는다. Cloudflare 자격증명과 달리 비밀값이 아니다.

Worker는 같은 R2 키 쌍을 시크릿 `R2_ACCESS_KEY_ID`·`R2_SECRET_ACCESS_KEY`로 갖고 다운로드 URL을 서명한다. EAS Build를 붙일 때는 위 값을 EAS 환경 변수(sensitive)로 옮긴다. `hot-updater.config.ts`는 `deploy`(플랫폼이 있는 호출)를 시작하기 전에 `EXPO_PUBLIC_HOT_UPDATER_API_KEY`와 Cloudflare 계정 ID·R2 버킷·R2 키 쌍·D1 ID·API 토큰 중 하나라도 없으면 멈춘다(`HOT_UPDATER_API_KEY`는 이 검사에 없다). 클라이언트 키 없이 나간 번들은 그 기기의 이후 업데이트를 막기 때문이다.

## 업데이트 배포

```sh
npx hot-updater deploy -p ios -c preview -m "<메시지>"     # 미리보기 채널
npx hot-updater bundle promote <ID> --target production --action copy   # 확인한 번들을 production으로
npx hot-updater bundle disable <ID>                         # 롤백
npx hot-updater console                                     # 웹 콘솔
```

`deploy`는 채널을 주지 않으면 `production`으로 간다. 확인한 미리보기 번들을 `promote`하는 흐름을 쓴다.

## 서버 운영

- 상태: `npx hot-updater doctor --server-base-url https://sprout-hot-updater.jinjinstar3.workers.dev`. `/version`은 공개다.
- Worker 설정은 `npx hot-updater agent infra setup --provider cloudflare --build expo`가 만든 스캐폴드를 위 리소스로 채우고, 플러그인 목록을 `apiKeys()`로 고쳐 배포했다. 스캐폴드는 커밋하지 않는다.
- 업그레이드: 패키지 넷을 함께 올리고 `npx hot-updater agent infra upgrade`의 안내를 `wrangler` 로그인 상태에서 따른다. 서버를 먼저 올린다.

## 실배포 검증 (2026-12-14)

시뮬레이터(iOS 27.1)에서 Release 빌드 하나로 실제 번들 배포 1회를 확인했다. 사용자 채널을 건드리지 않으려고 시험 채널 `ota-test`를 썼다.

1. `HOT_UPDATER_CHANNEL=ota-test npx expo prebuild -p ios --clean` 후 `xcodebuild -configuration Release -sdk iphonesimulator`로 빌드했다. 빌드된 `Info.plist`의 `HOT_UPDATER_CHANNEL`은 `ota-test`였다.
2. 설치 후 첫 실행: 내장 번들("Sprout" 제목)이 떴고, 시스템 로그에 `release-catalogs/fingerprint/ios/<ota-test>/<fingerprint 해시>` 요청이 찍혔다.
3. `App.tsx` 제목을 임시로 "Sprout (OTA 시험 번들)"로 바꿔 `npx hot-updater deploy -p ios -c ota-test`로 배포했다(R2 업로드·D1 기록 성공). 소스는 바로 되돌렸다.
4. 콜드 스타트 1회(다운로드) 후 다시 콜드 스타트하니 제목이 "Sprout (OTA 시험 번들)"로 바뀌었다. 앱이 업데이트를 받아 적용했다.
5. 시험 번들은 `hot-updater bundle disable`로 비활성화했다.

함께 확인한 것: `hot-updater doctor --scope infrastructure`가 전부 통과했다(`/version` 1.1.8·세대 1, 키 없는 카탈로그 요청 401, 키 있는 요청 통과). D1 마이그레이션 `0001_hot-updater_1.0.0.sql` 적용, Worker 바인딩 `DB`·`BUCKET`·`BUCKET_NAME`, 시크릿 두 개 등록을 확인했다.

확인하지 않은 것: 실기(iPhone 11) 설치는 하지 않았다. `production`·`preview` 채널로는 아직 배포하지 않았다. EAS Build와 EAS 환경 변수는 아직 연결하지 않았다(이 저장소에 EAS 프로젝트가 없다).
