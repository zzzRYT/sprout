# PR 시뮬레이터 As-is / To-be

Sprout PR은 화면이 바뀌면 변경 전(As-is)과 변경 후(To-be)를 시뮬레이터에서 찍어 PR에 나란히 보여 준다. 사람이든 에이전트든 명령 하나로 만든다.

```sh
npm run evidence                 # 로컬에만 생성: ~/Library/Caches/sprout-pr-evidence/out/<HEAD>/evidence.md
npm run evidence -- --publish    # 현재 브랜치의 PR에 이미지를 올리고 코멘트를 만들거나 갱신
npm run evidence -- --pr 12 --base <ref> --out <dir>
```

## 하는 일

1. **두 커밋 빌드.** As-is는 `origin/main`과 HEAD의 merge-base(`--base`로 바꿀 수 있다), To-be는 HEAD 커밋이다. 커밋되지 않은 변경은 찍히지 않으니 먼저 커밋한다. 각 커밋을 `git archive`로 임시 폴더에 풀어 `npm ci` → `expo prebuild -p ios --clean` → `xcodebuild -configuration Release -sdk iphonesimulator`로 빌드한다. 작업 중인 체크아웃과 `ios/`는 건드리지 않는다. 결과 `.app`은 트리 해시별로 `~/Library/Caches/sprout-pr-evidence/`에 캐시해, 같은 base는 다시 빌드하지 않는다. 빌드가 실패하면 임시 폴더를 남기고 경로를 출력한다.
2. **고정된 시뮬레이터.** 이 도구만 쓰는 기기 `Sprout PR Evidence (<기기>, <런타임>)`을 만든다. 다른 작업이 켜 둔 시뮬레이터는 건드리지 않는다. 실행마다 한 번 기기를 지우고(`simctl erase`) 부팅해 외관(라이트/다크)과 상태 바(9:41, Wi-Fi, 배터리 100%)를 고정하고, 합성 사진을 넣은 뒤 30초 기다린다. 새로 지운 기기는 부팅 직후 "Apple Intelligence 준비 완료" 같은 시스템 배너를 띄우는데, 시나리오마다 지우면 이 배너가 스크린샷을 가린다. 그래서 캡처마다 기기를 지우지 않고 앱 삭제·키체인 초기화·재설치·권한 초기화로 앱 상태만 새로 만든다. 언어·지역은 실행 인자(`-AppleLanguages`, `-AppleLocale`)로 고정한다.
3. **찍기.** 시나리오마다 As-is 앱과 To-be 앱을 차례로 새로 설치해 실행하고 `url`이 있으면 연 뒤 `waitMs`만큼 기다려 `simctl io screenshot --mask=black`으로 찍는다(Dynamic Island 영역을 늘 검게 칠해 실행마다 같은 모양이 된다). `recordSeconds`가 있으면 그동안 녹화해 GIF로 바꾼다(`ffmpeg` 필요).
4. **표 만들기.** `<out>/evidence.md`에 `| 시나리오 | As-is | To-be |` 표를 쓴다. 두 스크린샷이 바이트 단위로 같으면 "(변화 없음)"을 붙인다.
5. **게시(`--publish`/`--pr`).** 이미지를 이 저장소의 고아 브랜치 `pr-evidence`의 `pr-<번호>/`에 커밋해 푸시한다. git plumbing(`hash-object`·`commit-tree`)으로 만들기 때문에 체크아웃이나 워크트리를 바꾸지 않는다. 표의 이미지는 그 커밋 SHA로 고정한 `raw.githubusercontent.com` 주소를 쓴다. 그다음 `<!-- sprout-pr-evidence -->`로 시작하는 내 코멘트를 찾아 고치고, 없으면 새로 단다. 다시 실행하면 같은 코멘트가 최신 결과로 바뀐다.

빌드 환경에서는 `EXPO_NO_DOTENV=1`로 `.env.local`을 읽지 않는다. 그래서 OTA 클라이언트 키가 번들에 들어가지 않고, 앱은 업데이트를 확인하지 않는다(네트워크 없음). `GOOGLE_SERVICES_PLIST`도 지워 placeholder plist로 빌드한다. Release 빌드라 Metro와 `__DEV__` 진단 문구는 나오지 않는다.

## 시나리오 정의

`scripts/pr-evidence/scenarios.json`이 고정 환경과 찍을 화면 목록이다. 두 커밋 모두 HEAD의 이 파일을 쓴다. 아래 `review`는 필드를 보여 주는 예시이고 아직 없는 화면이다.

```json
{
  "device": "iPhone 17 Pro", "runtime": "iOS 26.5", "language": "ko", "locale": "ko_KR", "appearance": "light",
  "photos": 12,
  "scenarios": [
    { "id": "home", "title": "첫 화면 (예시 정원)", "waitMs": 5000 },
    { "id": "review", "title": "사진 검토", "url": "sprout://review", "grantPhotos": true, "recordSeconds": 6 }
  ]
}
```

| 필드 | 뜻 |
|---|---|
| `photos` (최상위) | 실행 시작에 사진 라이브러리에 넣을 합성 사진 수. 모든 시나리오와 두 커밋이 같은 라이브러리를 본다 |
| `id` | 파일 이름이 된다. 소문자·숫자·`-`, 중복 불가 |
| `title` | 표에 보일 이름 |
| `url` | 실행 후 `simctl openurl`로 여는 딥링크. 화면 진입점이다 |
| `waitMs` | 실행(또는 딥링크) 후 찍기 전까지 기다리는 시간. 기본 3000 |
| `grantPhotos` | `true`면 실행 전에 사진 접근을 허용한다. 없으면 권한은 묻지 않은 상태(`notDetermined`)다 |
| `recordSeconds` | 실행부터 녹화할 초. GIF로 표에 들어간다 |

새 화면을 만들거나 바꾸는 PR은 그 화면의 시나리오를 같은 PR에서 추가한다. 탭 같은 이동은 지원하지 않으니, 찍어야 할 화면은 딥링크(`url`)로 바로 열 수 있게 만든다. 시나리오의 딥링크가 base에 없으면 As-is는 base가 그 URL을 받았을 때의 화면이다.

## 합성 데이터만

저장소가 public이라 게시된 이미지는 누구나 본다. 사진은 `syntheticPng`가 만든 그라데이션 이미지만 넣고, 실제 사진이나 개인정보는 쓰지 않는다. 시뮬레이터는 실행마다 지워지며, iOS 시뮬레이터가 기본으로 넣어 두는 Apple 샘플 사진은 남을 수 있다. 화면에 계정·이메일 같은 값이 보이는 시나리오는 가짜 값으로 만든다.

시스템 배너는 준비 대기로 대부분 피하지만 완전히 막지는 못한다. 표에 배너가 찍혔으면 다시 실행한다(빌드는 캐시돼 캡처만 다시 한다).

## 준비물과 비용

- Xcode와 `scenarios.json`의 런타임(없으면 Xcode > Settings > Components에서 설치), CocoaPods, Node 22, 게시할 때 `gh` 로그인과 `origin` 푸시 권한, 녹화할 때 `ffmpeg`
- 빌드 한 번에 10분 안팎이 걸리고(같은 트리는 캐시), 캡처는 준비 1분 남짓에 장면당 수십 초다. 임시 폴더에 `node_modules`·Pods·DerivedData가 몇 GB 생긴다(성공하면 지운다). 캐시된 `.app`은 필요 없으면 `~/Library/Caches/sprout-pr-evidence/`를 지운다.
- 자동 서명은 `app.json`의 팀으로 한다. 시뮬레이터 빌드에서 서명이 막히면 Xcode에 그 팀 계정이 로그인되어 있는지 본다.

## CI는 선택

기본은 로컬 실행 + `--publish`다. GitHub 호스팅 macOS 러너는 Linux 러너보다 분당 비용이 10배이고, 이 앱의 두 번 빌드는 한 번에 수십 분이 걸릴 수 있다. 필요해지면 `workflow_dispatch`로만 도는 macOS 워크플로에서 `npm run evidence -- --pr <번호>`를 실행하는 방법을 쓸 수 있다(푸시 권한이 있는 `GITHUB_TOKEN`과 `contents: write`, `pull-requests: write` 필요). 지금은 만들지 않았다.

## 확인

`npm run test:scripts`가 시나리오 파일 검증, 합성 PNG, 표 마크다운을 시험한다(CI에서도 실행). 빌드·캡처·게시는 시뮬레이터와 GitHub가 필요해 CI 대상이 아니다.
