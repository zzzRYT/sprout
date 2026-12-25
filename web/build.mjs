// node web/build.mjs: puts the page, the rules and the Mac's own picture engine into one file, web/dist/sprout.html.
// It opens with a double click on any computer with a browser and asks nothing of the network.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = new URL('.', import.meta.url), read = path => readFileSync(new URL(path, here), 'utf8');
const mac = '../mac/Sources/';
// In the order PixelEngine.swift loads them.
const engine = [...read(mac + 'SproutTown/PixelEngine.swift').match(/for name in \[(.+?)\] \{/)[1].matchAll(/"(\w+)"/g)].map(m => m[1]);

/// The picture engine and the rules, for one `this`.
export const scripts = () => engine.map(name => read(`${mac}SproutTown/JS/${name}.js`)).concat(read('town.js')).join('\n;');

export function page() {
  const image = name => 'data:image/svg+xml,' + encodeURIComponent(read(`${mac}SproutMac/JournalArt/${name}.svg`).replace(/\n/g, ''));
  const icons = ['cargo', 'resident', 'house', 'roll', 'ribbon'].map(name => `--${name}: url("${image(name)}");`).join('\n');
  const parts = { icons, favicon: image('house'), style: read('page.css'), worker: scripts() + '\n;' + read('worker.js'), script: read('page.js') };
  for (const name in parts) if (/<\/(script|style)/i.test(parts[name])) throw new Error(name + ' would end its element early');
  return read('page.html').replace(/\/\*(\w+)\*\//g, (_, name) => parts[name]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(new URL('dist/', here), { recursive: true });
  const html = page(), out = new URL('dist/sprout.html', here);
  writeFileSync(out, html);
  console.log(fileURLToPath(out), Math.round(html.length / 1024) + ' KB');
}
