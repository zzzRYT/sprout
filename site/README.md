# Sprout 소개 페이지

https://sprout.jinjinstar.com 에 올라가는 소개, 다운로드, [개인정보 처리방침](privacy.html) 페이지다. 스크롤하면 화면 속 마을이 실제로 자란다. 영상이 아니라 Mac 앱과 같은 규칙과 그림(`mac/Sources/SproutTown/JS`)이 Web Worker에서 돈다.

| 파일 | 하는 일 |
| --- | --- |
| `index.html` · `style.css` · `privacy.html` | 글과 모양 |
| `page.js` | 스크롤 위치를 마을의 한 순간으로 바꾸고, 받은 그림을 보여 준다. 장면마다의 길이와 건물 수는 `ACTS`에 있다 |
| `town.js` | 워커. 보통 하루를 30일 살아 본 마을을 만들고 n채까지 그린다 |
| `release.mjs` | GitHub 공개 API에서 최신 정식 릴리스를 조회한다. 두 파일이 모두 올라와 있어야 내려받기가 보인다 |
| `build.mjs` | 위 파일과 마을 엔진, 그림을 `site/dist`에 모은다 |

```sh
node site/build.mjs             # site/dist
node --test site/check.mjs      # 릴리스 상태, 마을, 링크, 처리방침
python3 -m http.server --directory site/dist --bind 127.0.0.1   # http://127.0.0.1:8000
```

설치할 패키지는 없다(Node 22 이상).

## 올리기

Cloudflare Pages 프로젝트 `sprout-jinjinstar`에 `site/dist` 폴더를 직접 올린다(대시보드의 Create deployment, Production). 저장소와 자동으로 이어져 있지 않다. 잘못 올렸으면 같은 화면에서 이전 배포로 되돌린다.

도메인은 가비아 DNS의 CNAME(`sprout`)이 이 프로젝트를 가리킨다. 가비아의 네임서버(NS)는 그대로 유지한다.

## 처리방침

앱이 새 버전을 확인할 때(Sparkle)만 인터넷에 연결하는 동안에 맞는 글이다. 다른 곳에 연결하는 코드가 들어오면 `check.mjs`가 실패한다. 그때는 출시 전에 `privacy.html`의 내용과 시행일을 먼저 고친다. 세는 것이나 저장하는 것이 바뀔 때도 같다.
