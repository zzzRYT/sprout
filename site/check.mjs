import assert from 'node:assert/strict'
import { test } from 'node:test'
import { latest } from './public/release.mjs'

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
