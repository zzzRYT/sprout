import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { build, engine } from './build.mjs'
import { latest } from './release.mjs'

const zip = { name: 'Sprout-macOS.zip', state: 'uploaded', size: 100 }
const feed = { ...zip, name: 'appcast.xml' }
const release = { draft: false, prerelease: false, tag_name: 'v1.0', body: '<b>새 마을</b>', assets: [zip, feed] }
const load = data => latest(async () => Response.json(data))

test('미출시', async () => {
  assert.match((await latest(async () => new Response(null, { status: 404 }))).status, /첫 정식/)
})
test('오류와 비정식 버전', async () => {
  for (const result of [
    await latest(async () => Promise.reject(new Error())),
    await latest(async () => new Response(null, { status: 403 })),
    await latest(async () => new Response('bad json')),
    await load({ ...release, draft: true }),
    await load({ ...release, prerelease: true }),
  ]) assert.deepEqual(Object.keys(result), ['status'])
})
test('부분 업로드', async () => {
  for (const assets of [[], [zip], [feed], [zip, { ...feed, size: 0 }], [feed, { ...zip, state: 'starter' }]]) {
    assert.deepEqual(await load({ ...release, assets }), { status: '출시 파일을 준비하고 있어요. 잠시 후 다시 확인해 주세요.' })
  }
})
test('정식 출시', async () => {
  assert.deepEqual(await load(release), {
    status: 'v1.0 · macOS 13 이상',
    url: 'https://github.com/zzzRYT/sprout/releases/download/v1.0/Sprout-macOS.zip',
    notes: release.body,
  })
})

const open = (self = {}) => { new Function(engine()).call(self); return self.Show() }
const same = (a, b) => assert.ok(Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0, '그림이 다르다')
const calm = { w: 480, h: 300, reduce: true, dt: 0.1 }

test('마을은 스크롤한 만큼 자라고, 되돌리면 그때 모습으로 돌아온다', () => {
  const show = open(), first = Uint8Array.from(show.frame({ ...calm, n: 12 }).picture)
  assert.ok(show.life.homes.length > 200 && show.life.homes.at(-1).day === 30)
  assert.equal(show.frame({ ...calm, n: 90 }).n, 90)
  assert.throws(() => same(first, show.frame({ ...calm, n: 90 }).picture))
  let back
  for (let i = 0; i < 8; i++) back = show.frame({ ...calm, n: 12 })
  assert.equal(show.world.town.blocks.length, show.life.homes[11].roads)
  same(first, back.picture)
})
test('움직이는 마을은 한 채씩, 많이 밀리면 한꺼번에 따라잡는다', () => {
  const show = open(), scene = { w: 480, h: 300, dt: 0.05 }
  let now = show.frame({ ...scene, n: 3 })
  now = show.frame({ ...scene, n: 4 })
  assert.ok(now.busy && show.view.rising)
  for (let i = 0; i < 60 && now.busy; i++) now = show.frame({ ...scene, dt: 0.1, n: 4 })
  for (let i = 0; i < 40; i++) now = show.frame({ ...scene, n: 150 })
  assert.equal(now.n, 150)
})
test('페이지가 아는 한 달은 마을의 한 달과 같다', () => {
  const { homes } = open().life, [, week, day, month] = readFileSync(new URL('page.js', import.meta.url), 'utf8').match(/WEEK = (\d+), DAY = (\d+), MONTH = (\d+)/).map(Number)
  assert.deepEqual([7, 1, 30].map(d => homes.filter(home => home.day <= d).length), [week, day, month])
})
test('겨울밤에 눈은 빛나지 않는다', () => {
  const self = {}, show = open(self), sky = { from: 'winter', to: 'winter', mix: 0, rain: 0, wet: 0, snow: 0, cover: 0.8 }
  const picture = Buffer.from(show.frame({ w: 1200, h: 760, reduce: true, n: show.life.homes.length, sky, dusk: true }).picture)
  // A cap on a lamp or a hat is a few pixels; the snow that once lay on the molten iron was twenty.
  assert.ok(!picture.includes(Buffer.alloc(8, self.PixelGen.C('snow', 4))), '쇳물 위에 쌓인 눈이 하얗게 뜬다')
})
test('페이지가 부르는 파일이 모두 있고, 다른 곳에서 불러오는 것은 없다', () => {
  const dist = build()
  for (const page of ['index.html', 'privacy.html']) {
    const html = readFileSync(new URL(page, dist), 'utf8')
    for (const [, path] of html.matchAll(/<(?:img|script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)) assert.ok(existsSync(new URL(path, dist)), path)
    for (const [, path] of html.matchAll(/<a\b[^>]*?href="(?!https:|\.\/)([^"]+)"/g)) assert.ok(path[0] === '#' ? html.includes(`id="${path.slice(1)}"`) : existsSync(new URL(path, dist)), path)
  }
})
test('처리방침대로 앱은 새 버전을 확인할 때만 인터넷에 연결한다', () => {
  // When this fails, change privacy.html before the app goes out.
  const mac = new URL('../mac/', import.meta.url), code = [readFileSync(new URL('Package.swift', mac), 'utf8')]
  for (const file of readdirSync(new URL('Sources/', mac), { recursive: true })) if (file.endsWith('.swift')) code.push(readFileSync(new URL('Sources/' + file, mac), 'utf8'))
  assert.ok(code.length > 20)
  const sparkle = '.package(url: "https://github.com/sparkle-project/Sparkle"'
  assert.ok(code[0].includes(sparkle) && readFileSync(new URL('privacy.html', import.meta.url), 'utf8').includes('새 버전 확인'))
  code[0] = code[0].replace(sparkle, '')
  assert.doesNotMatch(code.join('\n'), /URLSession|NWConnection|URLRequest|WKWebView|https?:\/\/|\.package\(url/)
})
