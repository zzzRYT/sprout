import { readFileSync, writeFileSync } from 'node:fs';
const FORM = {
  tree: { zelkova: '느티나무', ginkgo: '은행나무', cherry: '벚나무', pine: '소나무', house: '나무집', willow: '버드나무', ancient: '속이 빈 고목' },
  lake: { island: '정자 섬', harbour: '나루터', lotus: '연못', falls: '폭포', beach: '물놀이터', mill: '물방앗간' },
  market: { rows: '천막 줄', well: '우물가 장', carts: '수레 장', tents: '뾰족 천막', flowers: '꽃 시장', fishers: '어시장' },
  bigmarket: { hall: '큰 지붕 장터', bigtop: '대형 천막', clock: '시계탑 광장', glass: '유리 시장', bazaar: '돔 바자르', court: '회랑 안마당' },
  shops: { corner: '모퉁이 거리', arcade: '유리 지붕 골목', sails: '차양 골목', lanterns: '등불 골목', gallery: '2층 회랑', canal: '물길 상점가' },
  factory: { saw: '방직 공장', timber: '제재소', kiln: '도자기 공장', brewery: '양조장', iron: '제철소', clockwork: '시계 공장' },
  sight: { wheel: '대관람차', arena: '원형 극장', stars: '천문대', giant: '거인 석상', balloon: '열기구', garden: '하늘 정원', beacon: '등대', windmill: '풍차 언덕', stones: '선돌' } };
const names = ["pixelgen","house","folk","scenes","places","places1","places2","places3","quarters"];
const js = names.map(n => readFileSync(`js/${n}.js`, 'utf8')).join('\n;'), ROWS = [['sight', '랜드마크'], ['lake', '호수'], ['tree', '큰 나무'], ['market', '장터'], ['bigmarket', '큰 장터'], ['shops', '상점가'], ['factory', '공장']];
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sprout 마을 시안</title><style>
:root{--bg:#eef2ea;--ink:#1c2a22;--soft:#55655b;--line:#c9d3c6;--card:#fff;--hot:#b8432f;--on:#fff;--sun:#ffd65c}
@media(prefers-color-scheme:dark){:root{--bg:#131a16;--ink:#e8efe6;--soft:#9fb0a4;--line:#2e3b33;--card:#1c2620;--hot:#e0694f;--on:#1a0f0c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Apple SD Gothic Neo","Pretendard","Noto Sans KR",system-ui,sans-serif;word-break:keep-all}
main{max-width:1280px;margin:0 auto;padding:20px 20px 56px}h1{font-size:26px;line-height:1.25;margin:0 0 14px;letter-spacing:-.02em;text-wrap:balance}h2{font-size:20px;margin:0;letter-spacing:-.01em}
.stage{position:relative;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#5a9a4a}
#town{display:block;width:100%;height:min(66vh,660px);min-height:380px;cursor:grab;touch-action:none;image-rendering:pixelated}#town:active{cursor:grabbing}#town.editing{cursor:pointer}#town:focus-visible{outline:3px solid var(--sun);outline-offset:-3px}
.bar{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;padding:12px 0}.set{display:flex;gap:6px;align-items:center}.set output{min-width:3.6em;text-align:center;font-variant-numeric:tabular-nums}
button{font:inherit;font-size:15px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:8px;min-height:40px;padding:6px 13px;cursor:pointer}button:hover{border-color:var(--soft)}button:focus-visible,input:focus-visible{outline:3px solid var(--hot);outline-offset:2px}button[aria-pressed=true]{background:var(--hot);border-color:var(--hot);color:var(--on)}
input[type=range]{width:190px;accent-color:var(--hot)}.soft{color:var(--soft);font-size:15px}
#panel{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:14px;margin-bottom:12px}#panel[hidden]{display:none}#panel .bar{padding:0 0 12px}#panel strong{font-size:17px}
.shapes{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.shape{padding:0;overflow:hidden;text-align:center}.shape canvas{display:block;width:100%;image-rendering:pixelated}.shape span{display:block;padding:6px}
.town{padding:0;overflow:hidden;line-height:0}.town canvas{width:100%;height:auto}section{margin-top:36px}.head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:10px}#row-tree{grid-template-columns:repeat(7,1fr)}@media(max-width:1000px){.row{grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))}#towns{grid-template-columns:1fr 1fr}#row-tree{grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}}@media(max-width:500px){.row{grid-template-columns:1fr}#row-tree{grid-template-columns:1fr 1fr}}figure{margin:0;flex:none;max-width:100%;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#63a24d}figure canvas{display:block;margin:0 auto;max-width:100%;image-rendering:pixelated}figcaption{background:var(--card);padding:6px 10px;font-size:15px;text-align:center}
@media(max-width:600px){main{padding:14px 14px 40px}#town{height:56vh}input[type=range]{width:140px}}
</style></head><body><main>
<h1>구역마다 크기가 다른 마을</h1>
<div class="stage"><canvas id="town" tabindex="0" role="img" aria-label="위에서 비스듬히 내려다본 픽셀 마을. 끌어서 옮기고 휠로 확대해요."></canvas></div>
<div class="bar">
<div class="set"><button type="button" id="left" aria-label="왼쪽으로 돌리기">↺ 왼쪽</button><button type="button" id="right" aria-label="오른쪽으로 돌리기">↻ 오른쪽</button><span id="side" class="soft" aria-live="polite">남쪽에서 보는 중</span></div>
<div class="set"><button type="button" id="out" aria-label="축소">−</button><output id="zoom">1배</output><button type="button" id="in" aria-label="확대">+</button><button type="button" id="all">전체</button></div>
<div class="set"><label for="size">마을 크기</label><input id="size" type="range" min="1" max="140" value="90"><button type="button" id="grow">자라는 모습 보기</button><button type="button" id="other">다른 마을</button></div>
<div class="set"><button type="button" id="night">밤으로</button><button type="button" id="edit" aria-pressed="false">편집</button></div>
<span id="count" class="soft"></span><span id="hint" class="soft" hidden>바꿀 건물을 누르세요</span></div>
<div id="panel" hidden><div class="bar"><strong id="what"></strong><button type="button" id="move" aria-pressed="false">옮기기</button><button type="button" id="spin">돌리기</button><button type="button" id="more">다른 모습 더 보기</button></div><div class="shapes" id="shapes"></div></div>
<section><div class="head"><h2>사람마다 다른 마을</h2></div><div class="row" id="towns"></div></section>
${ROWS.map(([id, name]) => `<section><div class="head"><h2>${name}</h2><button type="button" data-again="${id}" aria-label="${name} 다시 그리기">다시 그리기</button></div><div class="row" id="row-${id}"></div></section>`).join('\n')}
</main><script>window.ENGINE=window;window.FORM_NAMES=${JSON.stringify(FORM)};(function(){${js}
}).call(window.ENGINE);</script><script>${readFileSync('app.js', 'utf8')}</script></body></html>`;
writeFileSync('town-mock.html', html);
// The same page for a narrow frame inside a conversation: the frame's own colours, no title, fixed height.
const inline = html.replace('<html lang="ko">', '<html lang="ko" data-inline="1">').replace(/<h1>.*?<\/h1>/, '').replace('</style>', `:root{--ink:var(--foreground);--soft:var(--muted-foreground);--line:var(--border);--hot:var(--primary);--on:var(--primary-foreground)}body{background:none}main{padding:0;max-width:none}#town{height:440px;min-height:0}</style>`).replace('@media(prefers-color-scheme:dark){:root{--bg:#131a16;--ink:#e8efe6;--soft:#9fb0a4;--line:#2e3b33;--card:#1c2620;--hot:#e0694f;--on:#1a0f0c}}', '').replace('--card:#fff;', '').replace('height:min(66vh,660px);min-height:380px;', '').replace('#town{height:56vh}', '');
writeFileSync('town-inline.html', inline); console.log((inline.length / 1024).toFixed(0) + 'KB'); console.log((html.length / 1024).toFixed(0) + 'KB');
