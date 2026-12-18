import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { COMMENT_MARKER, evidenceMarkdown, parseScenarios, syntheticPng } from './lib.mjs';

const base = { device: 'iPhone 17 Pro', runtime: 'iOS 26.5', language: 'ko', locale: 'ko_KR', appearance: 'light' };

test('the committed scenarios.json is valid', () => {
  parseScenarios(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'));
});

test('parseScenarios rejects ids that cannot be file names and duplicates', () => {
  const parse = (scenarios) => () => parseScenarios(JSON.stringify({ ...base, scenarios }));
  assert.throws(parse([]), /at least one/);
  assert.throws(parse([{ id: '../x', title: 't' }]), /must match/);
  assert.throws(parse([{ id: 'a', title: 't' }, { id: 'a', title: 't' }]), /duplicate/);
  assert.throws(parse([{ id: 'a', title: 't', waitMs: -1 }]), /non-negative/);
  assert.throws(parse([{ id: 'a', title: 't', grantPhotos: 'yes' }]), /true or false/);
  assert.throws(() => parseScenarios(JSON.stringify({ ...base, photos: 1.5, scenarios: [{ id: 'a', title: 't' }] })), /photos/);
  assert.throws(parse([{ id: 'a', title: 't', url: 'garden' }]), /scheme/);
  assert.equal(parse([{ id: 'home', title: '첫 화면', url: 'sprout://garden', grantPhotos: true }])().scenarios.length, 1);
});

test('syntheticPng is a deterministic PNG of the asked size', () => {
  const png = syntheticPng(64, 32, 1);
  assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
  assert.equal(png.readUInt32BE(16), 64);
  assert.equal(png.readUInt32BE(20), 32);
  assert.deepEqual(png, syntheticPng(64, 32, 1));
  assert.notDeepEqual(png, syntheticPng(64, 32, 2));
});

test('evidenceMarkdown starts with the marker and lays out one row per scenario', () => {
  const md = evidenceMarkdown({
    config: base,
    base: 'aaa1111',
    head: 'bbb2222',
    rows: [
      { scenario: { id: 'home', title: '첫 화면' }, asis: ['home-asis.png'], tobe: ['home-tobe.png'], same: true },
      { scenario: { id: 'flow', title: '흐름' }, asis: ['flow-asis.png', 'flow-asis.gif'], tobe: ['flow-tobe.png'], same: false },
    ],
    media: (f) => `https://example.test/${f}`,
  });
  assert.ok(md.startsWith(COMMENT_MARKER));
  assert.match(md, /\| 첫 화면<br>`home`<br>\(변화 없음\) \| <img src="https:\/\/example.test\/home-asis.png" width="280"> \|/);
  assert.match(md, /flow-asis.png" width="280"><br><img src="https:\/\/example.test\/flow-asis.gif"/);
  assert.match(md, /`aaa1111` → To-be `bbb2222`/);
});
