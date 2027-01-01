/* The papers and tools over the town. The rules and the picture live in the worker; this shows what it says and passes on what is pressed. */
'use strict';
const $ = id => document.getElementById(id), { say } = Words;
const worker = new Worker(URL.createObjectURL(new Blob([$('engine').textContent], { type: 'text/javascript' })));
const send = (type, rest) => worker.postMessage({ type, ...rest });

// ---- what is kept in this browser

const store = {
  get(name) { try { return localStorage.getItem('sprout.' + name); } catch { return null; } },
  set(name, text) {
    try { text == null ? localStorage.removeItem('sprout.' + name) : localStorage.setItem('sprout.' + name, text); return true; } catch { return false; }
  },
};
// A town from before the quarters keeps its own name, so it is never written over.
let notes = null, saved = store.get('village') ?? store.get('town'), before = null;
const me = String(Math.random());

// ---- the language: the one chosen here, or else the browser's own

const language = Words.LANGUAGES.find(name => name === store.get('language')) ?? Words.pick(navigator.languages);
Words.speak(language);
document.documentElement.lang = language === 'zh' ? 'zh-Hans' : language;
/// The words that are written in the page itself.
for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); walk.nextNode();) {
  const at = walk.currentNode;
  if (at.nodeType === Node.TEXT_NODE) { if (at.parentNode.tagName !== 'SCRIPT' && at.data.trim()) at.data = at.data.replace(at.data.trim(), say(at.data.trim())); }
  else for (const name of ['title', 'aria-label']) if (at.hasAttribute(name)) at.setAttribute(name, say(at.getAttribute(name)));
}

function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = !text;
  clearTimeout(notice.timer);
  if (text) notice.timer = setTimeout(notice, 8000, '');
}

// ---- the picture

const view = $('view'), context = view.getContext('2d', { alpha: false });
const still = matchMedia('(prefers-reduced-motion: reduce)');
const look = { season: 'calendar', weather: 'auto', ...JSON.parse(store.get('look') || '{}') };
// Slow computers often have the system's animations off, which says little about a town. The user can say otherwise here.
const moves = () => look.motion ?? !still.matches;
const labels = [];
let buffer = null, spent = 0, due = 0, stopped = false, waiting = 0;

// The next frame is asked for once this one is on the screen, so a slow computer never has two to do. A hidden page never asks.
function ask() {
  if (stopped) return;
  const dots = devicePixelRatio || 1;
  worker.postMessage({ type: 'frame', pw: Math.max(1, Math.round(innerWidth * dots)), ph: Math.max(1, Math.round(innerHeight * dots)), reduce: !moves(), dots: hidden ? 0 : dots, spent, buffer }, buffer ? [buffer] : []);
  buffer = null;
}
/// Shows what the user does at once, however long the next frame had time.
function hurry() {
  if (!waiting) return;
  clearTimeout(waiting);
  waiting = due = 0;
  requestAnimationFrame(ask);
}

function draw({ w, h, scale, rate, cost, signs, pixels }) {
  const began = performance.now(), dots = devicePixelRatio || 1;
  if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
  // One pixel of the town is a whole number of the screen's, which the picture may overhang a little on every side.
  view.style.width = w * scale / dots + 'px';
  view.style.height = h * scale / dots + 'px';
  view.style.left = Math.floor((Math.round(innerWidth * dots) - w * scale) / 2) / dots + 'px';
  view.style.top = Math.floor((Math.round(innerHeight * dots) - h * scale) / 2) / dots + 'px';
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  // What is still to be done, over the gauges in the picture.
  while (labels.length < signs.length) labels.push($('town').appendChild(element('span', { className: 'sign', ariaHidden: 'true' })));
  labels.forEach((label, i) => {
    const sign = signs[i]; label.hidden = !sign?.text; if (label.hidden) return;
    if (label.textContent !== sign.text) label.textContent = sign.text;
    label.style.transform = `translate(${view.offsetLeft + (sign.x + .5) * scale / dots}px, ${view.offsetTop + sign.y * scale / dots}px) translate(-50%, -100%)`;
  });
  $('wait').hidden = true;
  buffer = pixels;
  spent = performance.now() - began;
  document.documentElement.dataset.pace = `${rate} ${cost.toFixed(2)}`;
  due = Math.max(due + 1000 / rate, began);
  waiting = setTimeout(() => { waiting = 0; requestAnimationFrame(ask); }, Math.max(0, due - performance.now() - 8));
}

// ---- hands on the picture

const act = (type, rest) => { send(type, rest); hurry(); };
const place = event => {
  const box = view.getBoundingClientRect();
  return { x: Math.floor((event.clientX - box.left) * view.width / box.width), y: Math.floor((event.clientY - box.top) * view.height / box.height) };
};
/// Where on the screen, in its own pixels from the middle.
const middle = (x, y) => ({ x: (x - innerWidth / 2) * (devicePixelRatio || 1), y: (y - innerHeight / 2) * (devicePixelRatio || 1) });
let fingers = new Map();
let start = null, spread = 0, wheel = 0, pointing = false;
const gap = () => { const [a, b] = fingers.values(); return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };

view.addEventListener('pointerdown', event => {
  if (notes?.first !== 'done' || event.button) return;
  view.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, event);
  if (fingers.size === 1) { start = { x: event.clientX, y: event.clientY, moved: false }; send('down', place(event)); }
  if (fingers.size === 2) { start = null; spread = gap(); send('lost'); }
});
view.addEventListener('pointermove', event => {
  if (!fingers.has(event.pointerId)) { if (!pointing && !fingers.size && notes?.first === 'done') { pointing = true; send('over', place(event)); } return; }
  fingers.set(event.pointerId, event);
  if (fingers.size === 2) {
    // Two fingers bring it closer a step at a time.
    const wide = gap(), [a, b] = fingers.values();
    if (wide > spread * 1.35 || wide < spread / 1.35) { act('zoom', { by: wide > spread ? 1 : -1, ...middle((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2) }); spread = wide; }
  } else if (start) {
    // A click is seldom perfectly still.
    start.moved ||= Math.hypot(event.clientX - start.x, event.clientY - start.y) > 3;
    if (start.moved) { view.style.cursor = 'grabbing'; act('drag', place(event)); }
  }
});
for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, event => {
  if (!fingers.has(event.pointerId)) return;
  fingers = new Map([...fingers].filter(([id]) => id !== event.pointerId));
  view.style.cursor = '';
  if (start) act(type === 'pointerup' ? 'up' : 'lost', place(event));
  start = null;
});
view.addEventListener('wheel', event => {
  event.preventDefault();
  if (notes?.first !== 'done') return;
  // Firefox counts lines, and two fingers on a touchpad come as small steps with the control key.
  wheel -= event.deltaY * (event.deltaMode ? 33 : 1) * (event.ctrlKey ? 8 : 1);
  if (Math.abs(wheel) < 90) return;
  act('zoom', { by: wheel > 0 ? 1 : -1, ...middle(event.clientX, event.clientY) });
  wheel = 0;
}, { passive: false });

// ---- the papers

const time = seconds => { const minutes = Math.floor(seconds / 60); return minutes < 60 ? say('{0}분', minutes) : say('{0}시간 {1}분', Math.floor(minutes / 60), minutes % 60); };
/// What can be done now, over the buttons for it.
function hint({ message, placing, shop, shelf, shelves, kept, chosen }) {
  if (placing) return (matchMedia('(hover: none)').matches ? say('{0}: 원하는 자리를 누르고 한 번 더 누르면 지어요. 다른 건물이 있던 자리도 돼요.', placing) : say('{0}: 원하는 자리를 누르면 지어요. 다른 건물이 있던 자리도 돼요.', placing)) + '\n' + message;
  if (message) return message;
  if (shop && shelf !== shelves[0]) return say('옛이야기와 세계 문화유산에서 본뜬 곳들이에요. 한 마을에 한 채씩, 사면 보관함으로 가요.');
  if (shop) return kept ? say('사 둔 건물이에요. 「놓기」를 누르고 원하는 자리를 고르세요.') : say('아직 비어 있어요. 상점에서 산 건물이 여기로 와요.');
  if (!chosen) return say('바꿀 건물을 고르세요. 다른 곳을 끌면 마을을 둘러볼 수 있어요.');
  if (chosen.fixed) return say('{0}은 마을의 한가운데라 그대로 있어요.', chosen.name);
  return [chosen.sort, chosen.name, chosen.story].filter(Boolean).join(' · ') + '\n' + ($('offers').hidden ? say('끌어서 옮기거나 돌려 보세요.') : say('끌어서 옮기거나 다른 모습을 골라 보세요.'));
}
let unfolded = store.get('journal') === 'open', hidden = false, cardFor = null;
$('journal-fold').onclick = () => { unfolded = !unfolded; store.set('journal', unfolded ? 'open' : null); show(); };

function show() {
  if (!notes) return;
  const { first, sites, editing, chosen, placing } = notes, plays = first === 'done' && !hidden;
  $('journal').hidden = $('tools').hidden = !plays;
  $('show').hidden = !hidden;
  if (hidden) $('settings').hidden = true;

  $('journal').classList.toggle('open', unfolded);
  $('journal-fold').setAttribute('aria-expanded', unfolded);
  $('time').textContent = time(notes.seconds);
  $('breaks').textContent = say('{0}번', notes.breaks);
  $('next').textContent = notes.next && say('다음 집은 {0}', notes.next);
  $('built').textContent = say('{0}채', notes.built);
  $('buildings').textContent = say('{0}채', notes.buildings);
  $('people').textContent = say('{0}명', notes.people);
  $('undetected').hidden = !detects || notes.detecting;
  $('news').textContent = notes.news;
  $('detect').checked = notes.detecting;
  view.setAttribute('aria-label', [say('마을'), say('건물 {0}채', notes.buildings), say('주민 {0}명', notes.people), ...sites.length ? [say('짓는 중 {0}', sites.join(say(', ')))] : []].join(' · '));
  $('undo-import').hidden = store.get('before') == null;

  $('panel').hidden = !editing || !plays;
  $('edit').setAttribute('aria-pressed', editing);
  const free = !!chosen && !chosen.fixed;
  $('edit').textContent = notes.coins ? say('편집 · 금화 {0}닢', notes.coins) : say('편집');
  $('purse').textContent = say('금화 {0}닢', notes.purse);
  $('collect').hidden = !notes.coins; $('collect').textContent = say('모두 받기 {0}닢', notes.coins);
  $('shop').setAttribute('aria-pressed', !!notes.shop);
  $('wares').hidden = $('shelves').hidden = !notes.shop; if (notes.shop) { shelve(notes.shop); for (const tab of $('shelves').children) { tab.setAttribute('aria-pressed', tab.value === notes.shelf); if (tab === $('shelves').firstChild) tab.textContent = `${say(tab.value)} ${notes.kept}`; } }
  $('hint').textContent = hint(notes);
  $('turn-building').hidden = !free && !placing; $('remove').hidden = !free; $('remove').textContent = free && chosen.bought ? say('보관하기') : say('허물기'); $('cancel').hidden = !placing;
  $('remove').disabled = free && chosen.building;
  $('undo').disabled = !notes.undo;

  if (first !== cardFor && (first !== 'done' || cardFor)) {
    cardFor = first;
    if (first === 'none') card(say('내 마을에 첫 집을 지어 보세요'), say('굴뚝집 한 채는 선물이에요. 주민이 바로 지어 줄 거예요.'), [say('집 하나 만들기'), () => act('first', { reduce: !moves() })], [say('저장한 마을 열기'), () => $('file').click()]);
    if (first === 'building') card(say('첫 굴뚝집을 짓고 있어요'), say('주민이 벽을 세우고 지붕을 올려요.'));
    if (first === 'done' && !moves()) notice(say('시스템 설정에 맞춰 움직임을 껐어요. 「설정 › 움직임」에서 켤 수 있어요.'));
    if (first === 'done') {
      const close = () => { $('card').hidden = true; $('journal-fold').focus(); }, begin = [say('마을 보기'), close], title = say('곁에 두면 마을이 자라요');
      const text = say('마을을 켜 두고 하던 일을 하세요. 함께한 시간만큼 건물이 하나씩 올라가고, 빈 땅이 없어지면 마을이 더 넓어져요.');
      if (detects && !notes.detecting) card(title, text + ' ' + say('활동 감지를 켜면 다른 창에서 일하는 동안에도 자라요. 컴퓨터를 쓰고 있는지만 알 뿐, 무엇을 하는지는 몰라요.'), [say('활동 감지 켜기'), () => { close(); detect(true); }], begin);
      else card(title, text, begin);
    }
  }
}

const element = (tag, properties, ...children) => { const e = Object.assign(document.createElement(tag), properties); e.append(...children); return e; };

function card(title, text, ...buttons) {
  $('card').hidden = false;
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card-buttons').replaceChildren(...buttons.map(([name, action], i) => element('button', { className: i ? '' : 'main', onclick: action }, name)));
  $('card-buttons').firstChild?.focus();
}

// ---- who is there

const detects = 'IdleDetector' in window;
async function detect(on) {
  if (on && await IdleDetector.requestPermission().catch(() => '') !== 'granted') { on = false; notice(say('브라우저가 활동 감지를 막고 있어요. 마을이 보이는 동안에만 자라요.')); }
  store.set('detect', on ? 'on' : null);
  send('detect', { on });
}
$('detect-row').hidden = !detects;
$('detect').onchange = () => detect($('detect').checked);
document.addEventListener('visibilitychange', () => send('seen', { on: !document.hidden }));

// ---- the tools

const keys = { '[': 'left', ']': 'right', '-': 'out', '+': 'in', '=': 'in', 0: 'whole' }, arrows = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] };
$('left').onclick = () => act('turn', { by: -1 });
$('right').onclick = () => act('turn', { by: 1 });
$('out').onclick = () => act('zoom', { by: -1 });
$('in').onclick = () => act('zoom', { by: 1 });
$('whole').onclick = () => act('whole');
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => notice(say('이 창에서는 전체 화면을 쓸 수 없어요.')));
document.onfullscreenchange = () => { $('full').textContent = document.fullscreenElement ? say('창으로') : say('전체 화면'); };
function hide(on) { hidden = on; if (on) edit(false); show(); (on ? $('show') : $('hide')).focus({ preventScroll: true }); }
$('hide').onclick = () => hide(true);
$('show').onclick = () => hide(false);
addEventListener('keydown', event => {
  if (event.target.matches('input, select') || event.ctrlKey || event.metaKey || event.altKey || notes?.first !== 'done') return;
  if (event.key.toLowerCase() === 'h' || event.key === 'ㅗ') hide(!hidden);
  if (keys[event.key]) $(keys[event.key]).click();
  if (arrows[event.key]) { event.preventDefault(); const [right, down] = arrows[event.key]; act('pan', { right, down }); }
  if (event.key === 'Enter' && notes.placing && event.target.tagName !== 'BUTTON') act('put');
  if (event.key === 'Escape' && notes.placing) $('cancel').click();
  else if (event.key === 'Escape') { edit(false); $('settings').hidden = true; $('settings-open').setAttribute('aria-expanded', false); }
});

const edit = on => act('edit', { on });
$('edit').onclick = () => edit(!notes.editing);
$('done').onclick = () => { edit(false); $('edit').focus(); };
$('turn-building').onclick = () => act('turnBuilding');
$('remove').onclick = () => act('remove');
$('cancel').onclick = () => { act('shop', { on: true }); $('shop').focus(); };
$('undo').onclick = () => act('undo');
$('collect').onclick = () => act('collect');
$('shop').onclick = () => act('shop', { on: !notes.shop });
function painted({ w, h, pixels }) {
  const picture = element('canvas', { width: w, height: h }); picture.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0); return picture;
}
let pictures = {}, shelf = '';
/// What the shop has. Again only when something about it changed, so that a button stays under the hand.
function shelve(wares) {
  if (!$('shelves').children.length) $('shelves').append(...notes.shelves.map(name => element('button', { value: name, onclick: () => act('shop', { on: true, shelf: name }) }, say(name))));
  const now = JSON.stringify(wares); if (now === shelf) return; shelf = now; const { form: at } = document.activeElement.dataset;
  $('wares').replaceChildren(...wares.map(({ form, name, tale, price, here, owned, short }) => element('article', {}, pictures[form], element('b', {}, name), element('p', {}, say('{0}.', tale)),
    element('span', {}, element('b', {}, owned ? '' : say('{0}닢', price)), here ? say('마을에 있어요') : !owned && short ? say('{0}닢 더 모으면', short) : ware(form, name, owned)))));
  for (const b of $('wares').querySelectorAll('button')) if (b.dataset.form === at) b.focus();
}
function ware(form, name, owned) {
  const b = element('button', { className: 'main', ariaLabel: owned ? say('{0} 놓기', name) : say('{0} 사기', name), onclick: () => act(owned ? 'place' : 'buy', { form }) }, owned ? say('놓기') : say('사기')); b.dataset.form = form; return b;
}
function offered(offers) {
  $('offers').hidden = !offers.length;
  $('offers').replaceChildren(...offers.map((offer, which) => {
    const { name } = offer, b = element('button', { onclick: () => act('reshape', { which }) }, painted(offer), name);
    b.setAttribute('aria-label', say('{0} 모습으로 바꾸기', name));
    return b;
  }), element('button', { onclick: () => act('more') }, say('다른 모습 더')));
}

$('settings-open').onclick = () => { $('settings').hidden = !$('settings').hidden; $('settings-open').setAttribute('aria-expanded', !$('settings').hidden); };
$('motion').checked = moves();
$('motion').onchange = () => { look.motion = $('motion').checked; store.set('look', JSON.stringify(look)); hurry(); };
for (const name of ['season', 'weather']) {
  $(name).value = look[name];
  $(name).onchange = () => { look[name] = $(name).value; store.set('look', JSON.stringify(look)); act('look', { look }); $('weather').disabled = look.season === 'off'; };
}
$('weather').disabled = look.season === 'off';
$('language').value = language;
$('language').onchange = () => { store.set('language', $('language').value); location.reload(); };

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
  if (file.size > 2e7) return notice(say('Sprout의 마을 파일이 아니에요.'));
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
    if (d.name === 'village') saved = d.text;
    if (!store.set(d.name, d.text) && d.name === 'village') notice(say('이 브라우저가 저장을 막고 있어요. 설정에서 마을을 파일로 저장하세요.'));
  },
  opened(d) {
    if (d.moved && !d.imported) notice(say('예전 마을의 집들이 새 마을로 이사했어요.'));
    if (!d.imported) return;
    if (before) store.set('before', before);
    cardFor = null;
    $('card').hidden = true;
    notice(say('마을을 열었어요.'));
  },
  undetected() { notice(say('활동 감지를 켜지 못했어요. 「설정」에서 다시 켤 수 있어요.')); },
  unreadable(d) {
    if (d.imported) return notice(say('Sprout의 마을 파일이 아니에요. 지금 마을은 그대로 있어요.'));
    // Never written over: the new town gets the usual place, the old text a place of its own.
    store.set('unreadable-' + Date.now(), saved);
    notice(say('저장된 마을을 읽지 못했어요. 원본은 따로 남겨 두고 새 마을을 시작해요.'));
  },
  offers(d) { offered(d.offers); },
  wares(d) { shelf = ''; $('wares').scrollTop = 0; pictures = Object.fromEntries(d.wares.map(ware => [ware.form, painted(ware)])); },
  pointed(d) {
    pointing = false;
    if (fingers.size) return;
    view.style.cursor = notes.placing ? 'crosshair' : notes.editing && d.name ? d.chosen ? 'grab' : 'pointer' : '';
    view.title = notes.editing ? '' : [d.name, d.story].filter(Boolean).join('\n');
  },
})[data.type](data);
worker.onerror = event => { stopped = true; card(say('마을을 그리지 못했어요'), say('새로 고쳐도 같으면 브라우저를 업데이트해 주세요. ({0})', event.message), [say('새로 고침'), () => location.reload()]); };

// Two windows on one town would each write over what the other did. The last one opened goes on.
addEventListener('storage', event => {
  if (event.key !== 'sprout.open' || event.newValue === me || stopped) return;
  stopped = true;
  card(say('다른 창에서 마을을 열었어요'), say('한 번에 한 창에서만 마을을 돌볼 수 있어요.'), [say('여기서 계속하기'), () => location.reload()]);
});
store.set('open', me);

send('speak', { language });
send('look', { look });
send('open', { text: saved, camera: JSON.parse(store.get('camera')) });
send('seen', { on: !document.hidden });
if (detects && store.get('detect')) send('detect', { on: true });
requestAnimationFrame(ask);
