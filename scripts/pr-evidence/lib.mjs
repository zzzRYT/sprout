import { Buffer } from 'node:buffer';
import { crc32, deflateSync } from 'node:zlib';

export const COMMENT_MARKER = '<!-- sprout-pr-evidence -->';
const ID = /^[a-z0-9][a-z0-9-]*$/;

/** Validates scenarios.json; ids become file names, so they stay slug-shaped and unique. */
export function parseScenarios(json) {
  const config = JSON.parse(json);
  for (const key of ['device', 'runtime', 'language', 'locale', 'appearance']) {
    if (typeof config[key] !== 'string' || !config[key]) throw new Error(`scenarios.json: "${key}" is required`);
  }
  if (config.photos !== undefined && !(Number.isInteger(config.photos) && config.photos >= 0)) {
    throw new Error('scenarios.json: "photos" must be a non-negative integer');
  }
  if (!Array.isArray(config.scenarios) || config.scenarios.length === 0) {
    throw new Error('scenarios.json: "scenarios" needs at least one entry');
  }
  const seen = new Set();
  for (const s of config.scenarios) {
    if (!ID.test(s.id ?? '')) throw new Error(`scenarios.json: id "${s.id}" must match ${ID}`);
    if (seen.has(s.id)) throw new Error(`scenarios.json: duplicate id "${s.id}"`);
    seen.add(s.id);
    if (typeof s.title !== 'string' || !s.title) throw new Error(`scenarios.json: "${s.id}" needs a title`);
    if (s.grantPhotos !== undefined && typeof s.grantPhotos !== 'boolean') {
      throw new Error(`scenarios.json: "${s.id}".grantPhotos must be true or false`);
    }
    if (s.url !== undefined && !/^[a-z][a-z0-9+.-]*:/.test(s.url)) throw new Error(`scenarios.json: "${s.id}" url needs a scheme`);
    for (const n of ['waitMs', 'recordSeconds']) {
      if (s[n] !== undefined && !(Number.isInteger(s[n]) && s[n] >= 0)) {
        throw new Error(`scenarios.json: "${s.id}".${n} must be a non-negative integer`);
      }
    }
  }
  return config;
}

/** A deterministic gradient PNG with no camera or personal content, for seeding the simulator photo library. */
export function syntheticPng(width, height, seed) {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * row + 1 + x * 3;
      raw[i] = (x * 255) / width + seed * 47;
      raw[i + 1] = (y * 255) / height + seed * 89;
      raw[i + 2] = ((x + y) * 128) / width + seed * 131;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolor RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The As-is | To-be comment. `media(file)` turns a captured file name into a link target; each row is
 * { scenario, asis, tobe, same } where asis/tobe are file names and same marks byte-identical captures.
 */
export function evidenceMarkdown({ config, base, head, rows, media }) {
  const cell = (file) =>
    file.endsWith('.png') || file.endsWith('.gif') ? `<img src="${media(file)}" width="280">` : `[${file}](${media(file)})`;
  const lines = [
    COMMENT_MARKER,
    '## 시뮬레이터 As-is / To-be',
    '',
    `${config.device} · ${config.runtime} · ${config.locale} · ${config.appearance} · Release 시뮬레이터 빌드 · 합성 데이터`,
    `As-is \`${base}\` → To-be \`${head}\``,
    '',
    '| 시나리오 | As-is | To-be |',
    '|---|---|---|',
  ];
  for (const { scenario, asis, tobe, same } of rows) {
    const name = `${scenario.title}<br>\`${scenario.id}\`${same ? '<br>(변화 없음)' : ''}`;
    lines.push(`| ${name} | ${asis.map(cell).join('<br>')} | ${tobe.map(cell).join('<br>')} |`);
  }
  lines.push('', '_`npm run evidence -- --publish` 로 생성·갱신 (사용법: `docs/pr-evidence.md`)_');
  return lines.join('\n') + '\n';
}
