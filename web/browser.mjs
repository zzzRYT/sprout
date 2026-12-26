// node web/browser.mjs chrome | edge | firefox: plays web/dist/sprout.html from the disk in a real browser without a window,
// and leaves pictures in web/dist. Speaks WebDriver to the driver in CHROMEWEBDRIVER, EDGEWEBDRIVER or GECKOWEBDRIVER,
// the folders GitHub's machines name; BROWSER_BINARY picks another browser than the installed one.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
const picture = async label => writeFileSync(new URL(`${name}-${label}.png`, dist), Buffer.from(await call('GET', '/screenshot'), 'base64'));
const text = id => `document.getElementById('${id}').textContent`;
/// How many colours the picture on the screen has.
const colours = `new Set(new Uint32Array(document.getElementById('view').getContext('2d').getImageData(0, 0, 400, 300).data.buffer)).size`;

try {
  for (let i = 0; ; i++) {
    try { session = '/session/' + (await call('POST', '/session', { capabilities: { alwaysMatch: capabilities } })).sessionId; break; }
    catch (error) { if (i > 50 || !/fetch failed/.test(error)) throw error; await sleep(100); }
  }
  await call('POST', '/url', { url: page });
  await until(`${text('card-title')}.includes('첫 집') && ${colours} > 20`);
  await picture('start');
  await click('#card-buttons .main');
  await until(`${text('card-title')}.includes('자라요')`);
  // Edge and Chrome can tell whether someone is at the computer, if they may.
  if (cdp) {
    await call('POST', '/permissions', { descriptor: { name: 'idle-detection' }, state: 'granted' });
    await call('POST', cdp, { cmd: 'Emulation.setIdleOverride', params: { isUserActive: true, isScreenUnlocked: true } });
  }
  await click('#card-buttons .main');
  if (cdp) await until(`document.getElementById('detect').checked`);

  // The time beside the town pays for what a resident wishes, and nobody has to press anything for it. Half a minute really
  // passes; the rest of a morning's work is written into the saved town.
  await until(`JSON.parse(localStorage.getItem('sprout.town')).journal?.seconds >= 25`, 60);
  await click('#wishes li:last-child .stamp');
  await until(`${text('reply')}.includes('부탁부터')`);
  await run(`(() => { const t = JSON.parse(localStorage.getItem('sprout.town')); const w = t.helper.wishes[0]; t.stock = w.kind === 'cottage' ? 5 : [8, 12, 16][w.tier]; t.helper.streak = 1500; localStorage.setItem('sprout.town', JSON.stringify(t)); })()`);
  await call('POST', '/refresh', {});
  await until(`${text('reply')}.includes('고마워요') && ${text('thanks')} === '2'`);
  await until(`${text('summary')}.includes('공사 중 1곳') && /^오늘 함께한 시간/.test(${text('today')})`);

  // Whoever touched nothing for five minutes was on a break, and is welcomed back.
  if (cdp) {
    await until(`document.getElementById('detect').checked`);
    for (const isUserActive of [false, true]) { await call('POST', cdp, { cmd: 'Emulation.setIdleOverride', params: { isUserActive, isScreenUnlocked: true } }); await sleep(1500); }
    await until(`${text('today')}.includes('쉬고 돌아오기 1번')`, 60);
  }

  // It is all there after closing the page.
  await call('POST', '/refresh', {});
  await until(`${text('thanks')} === '2' && ${text('summary')}.includes('공사 중 1곳') && ${colours} > 20`);
  await picture('town');

  // A second window takes over; the first one stops writing.
  const [first] = await call('GET', '/window/handles'), second = (await call('POST', '/window/new', { type: 'tab' })).handle;
  await call('POST', '/window', { handle: second });
  await call('POST', '/url', { url: page });
  await until(`${text('thanks')} === '2'`);
  await call('POST', '/window', { handle: first });
  await until(`${text('card-title')}.includes('다른 창')`);
  await call('POST', '/window', { handle: second });

  // A full town from a Mac, and back again.
  const plays = JSON.parse(readFileSync(new URL('parity.json', import.meta.url), 'utf8')).plays, full = JSON.parse(plays[0].ends.at(-1).town);
  full.wallClock = Date.now() / 1000 - 978307200;
  const file = join(mkdtempSync(join(tmpdir(), 'sprout-')), 'town.json');
  writeFileSync(file, '{"key":"oops"}');
  await type('#file', file);
  await until(`${text('notice')}.includes('아니에요')`);
  assert.equal(await run(text('thanks')), '2');
  writeFileSync(file, JSON.stringify(full));
  await type('#file', file);
  await until(`${text('thanks')} === '${full.helper.thanks}'`);
  await click('#settings-open');
  // GitHub's Windows machines have animations off.
  if (!await run(`document.getElementById('motion').checked`)) await click('#motion');
  await sleep(4000);
  await picture('full');
  await click('#settings-open');
  await click('#edit');
  await click('#view');
  await until(`${text('confirm-text')}.includes('철거할까요')`);
  const gone = `JSON.parse(localStorage.getItem('sprout.town')).buildings.concat(JSON.parse(localStorage.getItem('sprout.town')).landmarks).filter(b => b.demolition != null).length`;
  const already = await run(gone);
  await click('#confirm-yes');
  await until(`${gone} === ${already + 1}`);
  await click('#confirm-no');
  await click('#settings-open');
  const [rate, cost] = (await run('document.documentElement.dataset.pace')).split(' ').map(Number);
  await click('#undo-import');
  await until(`${text('thanks')} === '2'`);
  await click('#settings-open');

  // Everything over the town can go away and come back.
  await click('#hide');
  assert.equal(await run(`document.getElementById('board').hidden && document.getElementById('tools').hidden`), true);
  await click('#show');
  await until(`!document.getElementById('board').hidden`);
  console.log(`${name}: played on ${process.platform}. A full town took ${cost.toFixed(1)} ms a frame, shown ${rate} times a second.`);
} catch (error) {
  await picture('failed').catch(() => {});
  throw error;
} finally {
  if (session) await call('DELETE', '').catch(() => {});
  child.kill();
}
