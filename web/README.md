# Windows · Linux의 Sprout

브라우저로 여는 파일 하나다. 설치하지 않고, 인터넷에 연결하지 않아도 된다.

## 만들고 열기

```sh
node web/build.mjs   # web/dist/sprout.html (약 470 KB)
```

`sprout.html`을 두 번 누르면 열린다. Node 22가 없으면 PR의 CI 결과에서 `sprout-windows-latest`나 `sprout-ubuntu-latest`를 받으면 그 안에 들어 있다.

- **창 하나로 쓰기**: 주소창 없이 열려면 `msedge --app=file:///C:/.../sprout.html`(Windows)이나 `google-chrome --app=file:///home/.../sprout.html`(Linux)로 연다.
- **배경화면으로 쓰기**: HTML 파일을 배경으로 까는 앱에 이 파일을 고른다. Windows는 [Lively Wallpaper](https://github.com/rocksdanister/lively), Linux는 [Hidamari](https://github.com/jeffshee/hidamari)가 웹 페이지 배경을 지원한다고 안내한다. 「화면만 보기」(H 키)를 누르면 마을만 남는다. 이 앱들과 함께 쓰는 것은 아직 확인하지 않았다.

최근 버전의 Edge, Chrome, Firefox에서 열린다. Linux에는 한글 글꼴(예: `fonts-noto-cjk`)이 있어야 글자가 보인다.

## 저장

마을은 연 브라우저에만 저장된다. 브라우저에 따라 파일의 위치로 마을을 구분하므로, `sprout.html`을 다른 폴더로 옮기기 전에는 마을을 파일로 저장한다. 새 버전은 같은 자리에 덮어쓰면 이어진다. 다른 브라우저나 배경화면 앱에서 열면 다른 마을이다. 「설정 › 마을을 파일로 저장」과 「저장한 마을 열기」로 옮긴다.

Mac의 마을은 `~/Library/Application Support/Sprout/town.json`을 복사해 와서 연다. 캡처로 지은 집도 그대로 보인다. 다른 마을을 열어도 「열기 전 마을로 되돌리기」로 한 번 되돌릴 수 있다. 같은 브라우저에서 창을 둘 열면 나중에 연 창만 움직인다.

## Mac 앱과 다른 점

- 브라우저는 키보드 · 클릭 · 스크롤 · 복사 · 앱 전환 · 캡처 · 휴지통을 볼 수 없다. 그래서 **시간만으로** 자란다. 5분에 자재 1개이고, 25분 넘게 쓰다가 5분 넘게 쉬었다 돌아오면 3개를 더 준다. 행동에 따라 가게가 달라지지는 않는다(Mac에서 옮겨 온 마을은 그때까지의 행동을 따른다).
- 처음에는 마을이 화면에 보이는 동안만 센다. Chrome과 Edge에서 「설정 › 활동 감지」를 켜고 허락하면 다른 창에서 일하는 시간도 센다. 브라우저는 컴퓨터를 쓰고 있는지, 5분 넘게 비웠는지만 알려 준다. Firefox에는 이 기능이 없다. 창을 닫으면 어디서든 세지 않는다.
- 오래 가려 둔 탭은 브라우저가 재울 수 있고, 그동안은 세지 못할 수 있다. 창 하나로 띄워 두는 편이 낫다.
- 시스템에서 애니메이션을 꺼 두면 마을도 멈춘 그림으로 시작한다. 「설정 › 움직임」에서 켠다.
- 창이 가려지거나 최소화되면 그림을 그리지 않는다. 공사는 다시 보일 때 지난 시간만큼 이어진다.
- 화면이 작은 노트북에서는 배율을 1.25 · 1.5배처럼 잘게 맞춘다.

## 고칠 때

| 파일 | 하는 일 |
| --- | --- |
| `town.js` | Swift 규칙을 옮긴 것. `mac/Sources/SproutTown`과 함께 고친다 |
| `worker.js` | 마을을 갖고 그리는 쪽. 화면이 한 장 달라고 할 때만 움직인다 |
| `page.html` · `page.css` · `page.js` | 부탁판, 소식, 도구, 저장 |
| `parity.json` | Swift 규칙으로 기록한 플레이와 그 결과 |

```sh
node --test web/test.mjs              # 규칙이 Mac과 같은지, 잘못된 파일을 거르는지
node web/browser.mjs chrome           # 진짜 브라우저로 한 판(chrome, edge, firefox). 드라이버가 있어야 한다
SPROUT_RECORD=1 swift test --package-path mac --filter PortableTests   # 규칙을 일부러 바꿨을 때 다시 기록
```

그림 엔진(`mac/Sources/SproutTown/JS`)은 빌드할 때 그대로 들어오므로 따로 고칠 것이 없다.
