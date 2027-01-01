// node web/browser.mjs chrome | edge | firefox: plays web/dist/sprout.html from the disk in a real browser without a window,
// and leaves pictures in web/dist. Speaks WebDriver to the driver in CHROMEWEBDRIVER, EDGEWEBDRIVER or GECKOWEBDRIVER,
// the folders GitHub's machines name; BROWSER_BINARY picks another browser than the installed one.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const name = process.argv[2] || 'chrome', size = [1366, 768], binary = process.env.BROWSER_BINARY;
const chromium = { args: ['--headless=new', '--no-sandbox', `--window-size=${size}`], ...binary && { binary } };
const [folder, driver, capabilities] = {
  chrome: ['CHROMEWEBDRIVER', 'chromedriver', { browserName: 'chrome', 'goog:chromeOptions': chromium }],
  edge: ['EDGEWEBDRIVER', 'msedgedriver', { browserName: 'MicrosoftEdge', 'ms:edgeOptions': chromium }],
  firefox: ['GECKOWEBDRIVER', 'geckodriver', { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless', '--width=' + size[0], '--height=' + size[1]], ...binary && { binary } } }],
}[name];
const cdp = { chrome: '/goog/cdp/execute', edge: '/ms/cdp/execute' }[name];
const port = 9500 + process.pid % 400, dist = new URL('dist/', import.meta.url), page = new URL('sprout.html', dist).href;
const child = spawn(join(process.env[folder] || '', driver), ['--port=' + port], { stdio: 'ignore' });
let session = '';

async function call(method, path, body) {
  const response = await fetch(`http://127.0.0.1:${port}${session}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const { value } = await response.json();
  if (!response.ok) throw new Error(`${path}: ${value.message}`);
  return value;
}
const run = script => call('POST', '/execute/sync', { script: 'return ' + script, args: [] });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(script, seconds = 30) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const value = await run(script).catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error('waited too long for ' + script + '\n' + await run('document.body.innerText'));
    await sleep(100);
  }
}
const find = async css => `/element/${Object.values(await call('POST', '/element', { using: 'css selector', value: css }))[0]}`;
const click = async css => call('POST', await find(css) + '/click', {});
const type = async (css, text) => call('POST', await find(css) + '/value', { text });
/// A hand on the picture; from a place to itself is a click.
const drag = ([x, y], to) => call('POST', '/actions', { actions: [{ type: 'pointer', id: 'hand', parameters: { pointerType: 'mouse' }, actions: [
  { type: 'pointerMove', x, y, duration: 0 }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', x: to[0], y: to[1], duration: 300 }, { type: 'pointerUp', button: 0 }] }] });
const move = (x, y) => call('POST', '/actions', { actions: [{ type: 'pointer', id: 'hand', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x, y, duration: 0 }] }] });
const picture = async label => writeFileSync(new URL(`${name}-${label}.png`, dist), Buffer.from(await call('GET', '/screenshot'), 'base64'));
const saved = `JSON.parse(localStorage.getItem('sprout.village'))`;
/// Counts the time up to now, as coming back into sight does; by itself it counts twice a minute.
const count = `document.dispatchEvent(new Event('visibilitychange'))`;
const text = id => `document.getElementById('${id}').textContent`;
/// Pretends that somebody is at the computer or not, until the page is loaded again: then it is what this computer sees.
const someone = isUserActive => call('POST', cdp, { cmd: 'Emulation.setIdleOverride', params: { isUserActive, isScreenUnlocked: true } });
/// How many colours the picture on the screen has.
const colours = `(v => new Set(new Uint32Array(v.getContext('2d').getImageData(0, 0, v.width, v.height).data.buffer)).size)(document.getElementById('view'))`;

try {
  for (let i = 0; ; i++) {
    try { session = '/session/' + (await call('POST', '/session', { capabilities: { alwaysMatch: capabilities } })).sessionId; break; }
    catch (error) { if (i > 50 || !/fetch failed/.test(error)) throw error; await sleep(100); }
  }
  await call('POST', '/url', { url: page });
  // The town is played in Korean, whatever this computer speaks.
  await until(`document.documentElement.lang`);
  await run(`localStorage.setItem('sprout.language', 'ko')`);
  await call('POST', '/refresh', {});
  await until(`${text('card-title')}.includes('첫 집') && ${colours} > 20`);
  await picture('start');
  await click('#card-buttons .main');
  await until(`${text('card-title')}.includes('자라요')`);
  // Edge and Chrome can tell whether someone is at the computer, if they may.
  if (cdp) {
    await call('POST', '/permissions', { descriptor: { name: 'idle-detection' }, state: 'granted' });
    await someone(true);
  }
  await click('#card-buttons .main');
  if (cdp) await until(`document.getElementById('detect').checked`);

  // The time beside the town builds it, and nobody has to press anything for it. A few seconds really pass; the rest of a
  // morning's work is written into the saved town.
  await sleep(4000);
  await run(count);
  await until(`${saved}.day?.habits.working >= 4`);
  assert.equal(await run(`${saved}.done`), 1);
  await run(`(() => { const t = ${saved}; t.sites[0].got = t.sites[0].need - .05; t.stretch = 1500; localStorage.setItem('sprout.village', JSON.stringify(t)); })()`);
  await call('POST', '/refresh', {});
  if (cdp) await someone(true);
  await until(`!document.getElementById('journal').hidden`);
  await click('#journal-fold');
  await sleep(2000);
  await run(count);
  await until(`${text('news')}.includes('완성')`);
  await until(`${text('buildings')} === '2채' && ${text('built')} === '1채'`);

  // Whoever touched nothing for five minutes was on a break.
  if (cdp) {
    await until(`document.getElementById('detect').checked`);
    for (const there of [false, true]) { await someone(there); await sleep(1500); }
    await run(count);
    await until(`${text('breaks')} === '1번'`);
  }

  // What was finished left coins, and they buy what the shop has.
  const shown = `!document.getElementById('panel').hidden`;
  await click('#edit');
  await until(shown);
  await click('#collect');
  await until(`${text('purse')} === '금화 2닢' && document.getElementById('collect').hidden`);
  await click('#shop');
  await until(`document.querySelectorAll('#wares canvas').length === 9 && /28닢 더/.test(${text('wares')})`);
  await picture('shop');
  await click('#shelves button:nth-child(6)');
  await until(`document.querySelectorAll('#wares canvas').length === 14 && ${text('wares')}.includes('파르테논')`);
  await picture('shop-europe');
  await run(`(() => { const t = ${saved}; t.purse = 200; localStorage.setItem('sprout.village', JSON.stringify(t)); })()`);
  await call('POST', '/refresh', {});
  if (cdp) await someone(true);
  await until(`!document.getElementById('tools').hidden`);
  await click('#edit');
  await until(shown);
  await click('#shop');
  await until(`document.querySelectorAll('#wares button').length === 8`); // all but the dearest
  await click('#wares article:nth-child(7) button');
  await until(`${saved}.purse === 40 && ${text('hint')}.includes('보관함에 넣었어요') && document.querySelector('#shelves button').textContent === '보관함 1'`);
  // It waits in store until the hand says where, on top of a house if need be.
  await click('#shelves button:nth-child(1)');
  await until(`document.querySelectorAll('#wares article').length === 1`);
  await picture('store');
  await click('#wares button');
  await until(`document.getElementById('wares').hidden && !document.getElementById('cancel').hidden`);
  // Every town is another one, and in one so young there may be nothing that could fall: then it is free ground.
  let over = null, free = null;
  for (let i = 0; !over && i < 40; i++) {
    const at = [400 + 70 * (i % 8), 180 + 70 * Math.floor(i / 8)]; await move(...at); await sleep(80); const hint = await run(text('hint'));
    if (hint.includes('무너져요')) over = at; else if (!hint.includes('놓을 수 없어요')) free ||= at;
  }
  over ||= free; assert.ok(over, 'no ground anywhere'); await move(...over); await sleep(300);
  await picture('placing');
  await drag(over, over);
  await until(`${text('hint')}.includes('공사를 시작했어요') && ${saved}.items.some(it => it.d.form === 'dragon')`);
  await sleep(2000);
  await picture('bought');
  await click('#done'); await click('#whole');

  // It is all there after closing the page.
  const mine = await run(text('buildings'));
  await call('POST', '/refresh', {});
  await until(`${text('buildings')} === '${mine}' && ${colours} > 20`);
  // What goes up says how much of what is still to be done.
  await until(`[...document.querySelectorAll('.sign:not([hidden])')].some(sign => / 더$/.test(sign.textContent))`);
  await picture('town');

  // A second window takes over; the first one stops writing.
  const [first] = await call('GET', '/window/handles'), second = (await call('POST', '/window/new', { type: 'tab' })).handle;
  await call('POST', '/window', { handle: second });
  await call('POST', '/url', { url: page });
  await until(`${text('buildings')} === '${mine}'`);
  await call('POST', '/window', { handle: first });
  await until(`${text('card-title')}.includes('다른 창')`);
  await call('POST', '/window', { handle: second });

  // A town from a Mac, from before the quarters, moves in with all its houses.
  const file = join(mkdtempSync(join(tmpdir(), 'sprout-')), 'town.json');
  writeFileSync(file, '{"key":"oops","buildings":[]}');
  await type('#file', file);
  await until(`${text('notice')}.includes('아니에요')`);
  assert.equal(await run(text('buildings')), mine);
  await type('#file', fileURLToPath(new URL('../mac/Tests/SproutTownTests/Fixtures/town-0.4.json', import.meta.url)));
  await until(`parseInt(${text('buildings')}) > 70`);
  await click('#settings-open');
  // GitHub's Windows machines have animations off.
  if (!await run(`document.getElementById('motion').checked`)) await click('#motion');
  await click('#settings-open');
  await sleep(4000);
  const [rate, cost] = (await run('document.documentElement.dataset.pace')).split(' ').map(Number);
  await picture('full');

  // Looking around, by button, by key and by hand.
  const camera = `JSON.parse(localStorage.getItem('sprout.camera'))`;
  await click('#right');
  await until(`${camera}.q === 1`);
  await click('#in');
  await until(`${camera}.near === 1`);
  await drag([700, 500], [500, 420]);
  await until(`Math.abs(${camera}.x) + Math.abs(${camera}.y) > 20`);
  await sleep(1500);
  await picture('near');
  await click('#whole');
  await until(`${camera}.near === 0 && ${camera}.x === 0`);

  // Changing a building, and taking that back.
  await click('#edit');
  await until(`${text('hint')}.includes('고르세요')`);
  // The square stands in the middle; houses are all round it.
  for (const at of [[560, 340], [800, 330], [520, 420], [860, 420], [683, 230]]) { await drag(at, at); await sleep(700); if (await run(`!document.getElementById('turn-building').hidden`)) break; }
  await until(`document.querySelectorAll('#offers canvas').length === 4`);
  await picture('editing');
  const items = `JSON.stringify(${saved}.items)`, was = await run(items);
  await click('#offers button');
  await until(`${items} !== ${JSON.stringify(was)}`);
  await click('#undo');
  await until(`document.getElementById('undo').disabled && document.getElementById('offers').hidden`);
  await drag([683, 200], [683, 200]);
  await click('#done');
  await until(`document.getElementById('panel').hidden`);

  await click('#settings-open');
  await click('#undo-import');
  await until(`${text('buildings')} === '${mine}'`);
  await click('#settings-open');

  // Everything over the town can go away and come back.
  await click('#hide');
  assert.equal(await run(`document.getElementById('journal').hidden && document.getElementById('tools').hidden`), true);
  await click('#show');
  await until(`!document.getElementById('journal').hidden`);

  // The same town in the other languages.
  for (const [language, tag] of [['en', 'en'], ['ja', 'ja'], ['zh', 'zh-Hans']]) {
    await click('#settings-open');
    await click(`#language option[value=${language}]`);
    await until(`document.documentElement.lang === '${tag}' && parseInt(${text('buildings')}.match(/\\d+/)) === ${parseInt(mine)}`);
    await until(`${colours} > 20`);
    assert.doesNotMatch(await run('document.body.innerText'), /[가-힣]/);
    await picture(language);
  }
  console.log(`${name}: played on ${process.platform}. A town of eighty took ${cost.toFixed(1)} ms a frame, shown ${rate} times a second.`);
} catch (error) {
  await picture('failed').catch(() => {});
  throw error;
} finally {
  if (session) await call('DELETE', '').catch(() => {});
  child.kill();
}
