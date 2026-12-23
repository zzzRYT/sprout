# Sprout 다운로드 페이지

Cloudflare Pages에서 GitHub 저장소를 연결할 때 프로덕션 브랜치는 `main`, 프레임워크는 None, 루트는 `site`, 빌드 명령은 `exit 0`, 출력 디렉터리는 `public`으로 지정한다. 환경 변수나 토큰은 필요 없다.

가비아의 기존 네임서버(NS)는 그대로 유지한다. 승인 후 다음 순서로 연결한다.

1. 먼저 Cloudflare Pages 프로젝트의 Custom domains에 `sprout.jinjinstar.com`을 등록한다.
2. 가비아 DNS에서 호스트 `sprout`의 CNAME 대상을 해당 프로젝트에 실제로 발급된 `*.pages.dev` 호스트명으로 설정한다. 와일드카드, 프로토콜, 경로는 입력하지 않는다.

저장소 루트에서 `node --test site/check.mjs`로 상태별 동작을 확인한다. 로컬 확인은 `python3 -m http.server --directory site/public --bind 127.0.0.1`로 실행하고 http://127.0.0.1:8000 을 연다.

브라우저가 GitHub 공개 API에서 최신 정식 릴리스를 조회한다. 두 파일이 모두 uploaded 상태이고 크기가 양수여야 다운로드가 열린다. API 호출 한도 초과나 네트워크 오류 시 새로고침으로 재시도한다. 마을 이미지는 mac/docs/screenshots/wallpaper.png의 사본이다.

[모바일 확인 화면](mobile.png)은 테스트용 릴리스로 촬영했다.
