/* The papers over the town. The rules and the picture live in the worker; this shows what it says and passes on what is pressed. */
'use strict';
const $ = id => document.getElementById(id);
const worker = new Worker(URL.createObjectURL(new Blob([$('engine').textContent], { type: 'text/javascript' })));
const send = (type, rest) => worker.postMessage({ type, ...rest });

// ---- what is kept in this browser

const store = {
  get(name) { try { return localStorage.getItem('sprout.' + name); } catch { return null; } },
  set(name, text) {
    try { text == null ? localStorage.removeItem('sprout.' + name) : localStorage.setItem('sprout.' + name, text); return true; } catch { return false; }
  },
};
let notes = null, saved = store.get('town'), before = null;
const me = String(Math.random());

function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = !text;
  clearTimeout(notice.timer);
  if (text) notice.timer = setTimeout(notice, 8000, '');
}

// ---- the picture

const view = $('view'), context = view.getContext('2d', { alpha: false }), small = document.createElement('canvas'), smallContext = small.getContext('2d', { alpha: false });
const still = matchMedia('(prefers-reduced-motion: reduce)');
const look = { season: 'calendar', weather: 'auto', ...JSON.parse(store.get('look') || '{}') };
// Slow computers often have the system's animations off, which says little about a town. The user can say otherwise here.
const moves = () => look.motion ?? !still.matches;
let buffer = null, spent = 0, due = 0, stopped = false, fit = { width: 1, height: 1, scale: 1 };

// The next frame is asked for once this one is on the screen, so a slow computer never has two to do. A hidden page never asks.
function ask() {
  if (stopped) return;
  const dots = devicePixelRatio || 1;
  worker.postMessage({ type: 'frame', pw: Math.max(1, Math.round(innerWidth * dots)), ph: Math.max(1, Math.round(innerHeight * dots)), reduce: !moves(), spent, buffer }, buffer ? [buffer] : []);
  buffer = null;
}

function draw({ width, height, scale, rate, cost, pixels }) {
  const began = performance.now(), whole = Number.isInteger(scale), up = whole ? 1 : Math.ceil(scale), dots = devicePixelRatio || 1;
  const image = new ImageData(new Uint8ClampedArray(pixels), width, height);
  if (view.width !== width * up || view.height !== height * up) { view.width = width * up; view.height = height * up; }
  view.style.width = width * scale / dots + 'px';
  view.style.height = height * scale / dots + 'px';
  view.className = whole ? 'whole' : '';
  if (whole) context.putImageData(image, 0, 0);
  else {
    // Enlarged to whole pixels first and then shrunk softly, so every pixel comes out the same size.
    if (small.width !== width || small.height !== height) { small.width = width; small.height = height; }
    smallContext.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(small, 0, 0, width * up, height * up);
  }
  $('wait').hidden = true;
  buffer = pixels;
  fit = { width, height, scale };
  spent = performance.now() - began;
  document.documentElement.dataset.pace = `${rate} ${cost.toFixed(2)}`;
  due = Math.max(due + 1000 / rate, began);
  setTimeout(() => requestAnimationFrame(ask), Math.max(0, due - performance.now() - 8));
}

const place = event => {
  const box = view.getBoundingClientRect();
  return { x: Math.floor((event.clientX - box.left) * fit.width / box.width), y: Math.floor((event.clientY - box.top) * fit.height / box.height) };
};
let pointing = false;
view.addEventListener('pointermove', event => { if (!pointing) { pointing = true; send('point', { ...place(event), press: false }); } });
view.addEventListener('click', event => send('point', { ...place(event), press: true }));

// ---- the papers

const papers = JSON.parse(store.get('papers') || '{"board":true,"journal":false}');
let hidden = false, editing = false, picked = null, cardFor = null;

function fold() {
  for (const name of ['board', 'journal']) {
    $(name).classList.toggle('open', papers[name]);
    $(name + '-fold').setAttribute('aria-expanded', papers[name]);
  }
  store.set('papers', JSON.stringify(papers));
}
for (const name of ['board', 'journal']) $(name + '-fold').onclick = () => { papers[name] = !papers[name]; fold(); show(); };

function element(tag, properties, ...children) {
  const e = Object.assign(document.createElement(tag), properties);
  e.append(...children);
  return e;
}
const help = (what, value) => () => send('help', { help: [what, value] });
const press = (text, label, className, action, disabled = false) => {
  const b = element('button', { className, onclick: action, disabled }, text);
  b.setAttribute('aria-label', label);
  return b;
};

/// Fills a list, and only when it reads differently, so the keyboard keeps its place in it.
const lists = {};
function list(id, items, row) {
  const key = JSON.stringify(items);
  if (lists[id] === key) return;
  lists[id] = key;
  const at = [...$(id).querySelectorAll('button, input')].indexOf(document.activeElement);
  $(id).replaceChildren(...items.map(row));
  if (at >= 0) { const all = [...$(id).querySelectorAll('button:enabled, input')]; (all[Math.min(at, all.length - 1)] || $('board-fold')).focus(); }
}

function show() {
  if (!notes) return;
  const { board, first } = notes, next = board.wishes.find(w => w.id === board.current), plays = first === 'done' && !hidden;
  $('board').hidden = $('journal').hidden = $('tools').hidden = !plays;
  $('show').hidden = !hidden;
  if (hidden) $('settings').hidden = true;
  $('board-brief').textContent = papers.board ? '' : `자재 ${board.materials}${next ? '/' + next.cost : ''}${board.favors.length ? ` · 손길 ${board.favors.length}` : ''}`;
  $('materials').textContent = board.materials + '개';
  $('thanks').textContent = board.thanks;
  $('next').textContent = board.next ? ` ${board.next.name}까지 ${board.next.thanks}` : '';
  $('feasting').textContent = board.feasting ? '잔치 중!' : board.habit ? board.habit + '가 많은 마을' : '자재가 차면 알아서 지어요';
  list('wishes', board.wishes.map(w => ({ ...w, have: w === next ? board.materials : null })), w => element('li', {}, element('span', {}, element('b', {}, w.who), w.text),
    w.have != null ? gauge(w)
      : press(w.crowded ? '빈자리 없음' : `먼저 · ${w.cost}`, w.crowded ? '빈자리가 없어요' : `${w.who}의 부탁 먼저 들어주기, 자재 ${w.cost}개`, 'stamp', help('prefer', w.id), w.crowded),
    press('↻', '다른 부탁 듣기', 'small', help('pass', w.id))));
  list('favors', board.favors.length ? board.favors : [null], f => f ? element('li', {}, element('span', {}, f.text), press('돕기 +3', f.text + ' 돕기, 자재 3개', 'stamp', help('tend', f.id)))
    : element('li', { className: 'none' }, '지금은 모두 괜찮아요'));
  $('reply').textContent = notes.reply || '하던 일을 하세요. 마을은 그 옆에서 자라요.';

  $('journal-brief').textContent = notes.shortage ? `주택 ${notes.shortage}채 부족` : `주민 ${notes.population}명`;
  $('journal-brief').className = notes.shortage ? 'brief alarm' : 'brief';
  $('population').textContent = notes.population + '명';
  $('homes').textContent = notes.homes + '채';
  $('shortage').textContent = notes.shortage ? ` ${notes.shortage}채 부족` : '';
  const summary = `굴뚝집 ${notes.cottages}채 · 가게 ${notes.shops}채 · 공사 중 ${notes.works}곳` + (notes.queued ? ` · 대기 ${notes.queued}채` : '');
  $('summary').textContent = summary;
  const minutes = Math.floor(notes.seconds / 60);
  $('today').textContent = `오늘 함께한 시간 ${minutes < 60 ? '' : Math.floor(minutes / 60) + '시간 '}${minutes % 60}분 · 모은 자재 ${notes.gathered}개` + (notes.breaks ? ` · 쉬고 돌아오기 ${notes.breaks}번` : '');
  $('detect').checked = notes.detecting;
  $('landmarks').textContent = notes.landmarks.join(', ');
  $('news').textContent = notes.news || (notes.occupied >= notes.limit ? '마을이 가득 찼어요. 철거하면 다시 지을 수 있어요.' : `건물 ${notes.occupied}/${notes.limit}채`);
  view.setAttribute('aria-label', `마을. ${summary} · 주민 ${notes.population}명`);
  for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.rate === notes.speed);
  $('land-row').hidden = notes.lands.length < 2;
  $('land').value = notes.land;
  $('undo-import').hidden = store.get('before') == null;

  if (first !== cardFor && (first !== 'done' || cardFor)) {
    cardFor = first;
    if (first === 'none') card('내 마을에 첫 집을 지어 보세요', '굴뚝집 한 채는 선물이에요. 이웃이 바로 지어 줄 거예요.', ['집 하나 만들기', () => send('first')], ['저장한 마을 열기', () => $('file').click()]);
    if (first === 'building') card('첫 굴뚝집을 짓고 있어요', '별빛을 따라 자재가 도착하면 주민이 집을 지어요.');
    if (first === 'done' && !moves()) notice('시스템 설정에 맞춰 움직임을 껐어요. 「설정 › 움직임」에서 켤 수 있어요.');
    if (first === 'done') {
      const close = () => { $('card').hidden = true; $('board-fold').focus(); }, start = ['마을 보기', close];
      const text = '마을을 켜 두고 하던 일을 하세요. 함께한 시간만큼 자재가 모이고, 자재가 차면 이웃이 알아서 지어요.';
      if (detects && !notes.detecting) card('곁에 두면 마을이 자라요', text + ' 활동 감지를 켜면 다른 창에서 일하는 동안에도 자라요. 컴퓨터를 쓰고 있는지만 알 뿐, 무엇을 하는지는 몰라요.', ['활동 감지 켜기', () => { close(); detect(true); }], start);
      else card('곁에 두면 마을이 자라요', text, start);
    }
  }
}

function card(title, text, ...buttons) {
  $('card').hidden = false;
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card-buttons').replaceChildren(...buttons.map(([name, action], i) => element('button', { className: i ? '' : 'main', onclick: action }, name)));
  $('card-buttons').firstChild?.focus();
}

function gauge(w) {
  const e = element('span', { className: 'gauge', role: 'img', ariaLabel: `다음 차례, 자재 ${w.cost}개 중 ${w.have}개` }, `자재 ${w.have}/${w.cost}`);
  e.style.setProperty('--full', Math.min(100, w.have / w.cost * 100) + '%');
  return e;
}

// ---- who is there

const detects = 'IdleDetector' in window;
async function detect(on) {
  if (on && await IdleDetector.requestPermission().catch(() => '') !== 'granted') { on = false; notice('브라우저가 활동 감지를 막고 있어요. 마을이 보이는 동안에만 자라요.'); }
  store.set('detect', on ? 'on' : null);
  send('detect', { on });
}
$('detect-row').hidden = !detects;
$('detect').onchange = () => detect($('detect').checked);
document.addEventListener('visibilitychange', () => send('seen', { on: !document.hidden }));

// ---- the tools

$('speeds').onclick = event => { if (event.target.dataset.rate) send('speed', { rate: +event.target.dataset.rate }); };
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => notice('이 창에서는 전체 화면을 쓸 수 없어요.'));
document.onfullscreenchange = () => { $('full').textContent = document.fullscreenElement ? '창으로' : '전체 화면'; };
function hide(on) { hidden = on; if (on) edit(false); show(); (on ? $('show') : $('hide')).focus({ preventScroll: true }); }
$('hide').onclick = () => hide(true);
$('show').onclick = () => hide(false);
addEventListener('keydown', event => {
  if (event.target.matches('input, select') || event.ctrlKey || event.metaKey || event.altKey || notes?.first !== 'done') return;
  if (event.key.toLowerCase() === 'h' || event.key === 'ㅗ') hide(!hidden);
  if (event.key === 'Escape') { edit(false); $('settings').hidden = true; $('settings-open').setAttribute('aria-expanded', false); }
});

function edit(on) {
  editing = on; picked = null;
  $('edit').setAttribute('aria-pressed', on);
  $('confirm').hidden = !on;
  choose(null);
  send('edit', { on });
}
function choose(it) {
  picked = it;
  $('confirm-text').textContent = it ? it.name + ', 철거할까요?' : '철거할 건물을 누르세요.';
  $('confirm-yes').disabled = !it;
}
$('edit').onclick = () => edit(!editing);
$('confirm-no').onclick = () => edit(false);
$('confirm-yes').onclick = () => { if (picked) send('demolish', picked); choose(null); };

$('settings-open').onclick = () => { $('settings').hidden = !$('settings').hidden; $('settings-open').setAttribute('aria-expanded', !$('settings').hidden); };
$('motion').checked = moves();
$('motion').onchange = () => { look.motion = $('motion').checked; store.set('look', JSON.stringify(look)); };
for (const name of ['season', 'weather']) {
  $(name).value = look[name];
  $(name).onchange = () => { look[name] = $(name).value; store.set('look', JSON.stringify(look)); send('look', { look }); $('weather').disabled = look.season === 'off'; };
}
$('weather').disabled = look.season === 'off';
$('land').append(...[['valley', '들꽃 골짜기'], ['river', '강 건너 나루'], ['hill', '언덕 너머']].map(([value, name]) => element('option', { value }, name)));
$('land').onchange = () => send('land', { land: $('land').value });

$('export').onclick = () => {
  const link = element('a', { href: URL.createObjectURL(new Blob([saved], { type: 'application/json' })), download: 'sprout-town.json' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  if (file.size > 2e7) return notice('Sprout의 마을 파일이 아니에요.');
  before = notes?.first === 'none' ? null : saved;
  send('open', { text: await file.text(), imported: true });
};
$('undo-import').onclick = () => { const text = store.get('before'); before = null; if (text) { store.set('before', null); send('open', { text, imported: true }); } };

// ---- what the worker says

worker.onmessage = ({ data }) => ({
  frame: draw,
  notes(d) { notes = d.notes; show(); },
  save(d) {
    if (stopped) return;
    saved = d.text;
    if (!store.set('town', d.text)) notice('이 브라우저가 저장을 막고 있어요. 설정에서 마을을 파일로 저장하세요.');
  },
  opened(d) {
    if (!d.imported) return;
    if (before) store.set('before', before);
    cardFor = null;
    $('card').hidden = true;
    notice('마을을 열었어요.');
  },
  undetected() { notice('활동 감지를 켜지 못했어요. 「설정」에서 다시 켤 수 있어요.'); },
  unreadable(d) {
    if (d.imported) return notice('Sprout의 마을 파일이 아니에요. 지금 마을은 그대로 있어요.');
    // Never written over: the new town gets the usual place, the old text a place of its own.
    store.set('unreadable-' + Date.now(), saved);
    notice('저장된 마을을 읽지 못했어요. 원본은 따로 남겨 두고 새 마을을 시작해요.');
  },
  pointed(d) {
    if (!d.press) pointing = false;
    view.style.cursor = d.asks || editing && d.picked ? 'pointer' : '';
    view.title = d.picked && !editing ? d.picked.name : '';
    if (d.press && editing) choose(d.picked);
    if (d.press && d.asks < 0 && !papers.board) $('board-fold').click();
  },
})[data.type](data);
worker.onerror = event => { stopped = true; card('마을을 그리지 못했어요', `새로 고쳐도 같으면 브라우저를 업데이트해 주세요. (${event.message})`, ['새로 고침', () => location.reload()]); };

// Two windows on one town would each write over what the other did. The last one opened goes on.
addEventListener('storage', event => {
  if (event.key !== 'sprout.open' || event.newValue === me || stopped) return;
  stopped = true;
  card('다른 창에서 마을을 열었어요', '한 번에 한 창에서만 마을을 돌볼 수 있어요.', ['여기서 계속하기', () => location.reload()]);
});
store.set('open', me);

fold();
send('look', { look });
send('open', { text: saved });
send('seen', { on: !document.hidden });
if (detects && store.get('detect')) send('detect', { on: true });
requestAnimationFrame(ask);
