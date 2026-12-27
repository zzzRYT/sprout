// node site/build.mjs: puts the page together in site/dist – its own files, the Mac app's rules and pictures as one worker,
// screenshots from the Mac app, and still pictures of the same town for the first moment, the end and shared links.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { image, scripts } from '../web/build.mjs'

const here = new URL('.', import.meta.url), dist = new URL('dist/', here), read = name => readFileSync(new URL(name, here), 'utf8')
export const engine = () => scripts() + '\n;' + read('town.js')

/// A picture in the town's own palette, every pixel `size` wide.
function png(pixels, w, h, palette, size) {
  const rows = Buffer.alloc((w * size + 1) * h * size)
  for (let y = 0, o = 0; y < h * size; y++) { o++; for (let x = 0; x < w * size; x++) rows[o++] = pixels[Math.floor(y / size) * w + Math.floor(x / size)] }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), sum = Buffer.alloc(4)
    length.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([length, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w * size, 0); head.writeUInt32BE(h * size, 4); head.set([8, 3], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

export function build() {
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(dist, { recursive: true })
  const put = (name, data) => writeFileSync(new URL(name, dist), data)
  for (const name of ['index.html', 'privacy.html', 'page.js', 'release.mjs']) put(name, read(name))
  put('style.css', read('style.css').replace('/*icons*/', `--roll: url("${image('roll')}");`))
  put('icon.svg', decodeURIComponent(image('house').split(',')[1]))
  put('engine.js', engine())
  const shots = new URL('../mac/docs/screenshots/', here)
  copyFileSync(new URL('editing.png', shots), new URL('editing.png', dist))
  copyFileSync(new URL('capture-suck.png', shots), new URL('capture.png', dist))

  const self = {}
  new Function(engine()).call(self)
  const show = self.Show(), palette = self.Sprout.palette(), calm = { mix: 0, rain: 0, wet: 0, snow: 0, cover: 0 }
  const still = (name, w, h, size, scene) => put(name, png(show.frame({ w, h, reduce: true, ...scene }).picture, w, h, palette, size))
  const spring = { ...calm, from: 'spring', to: 'spring' }, winter = { ...calm, from: 'winter', to: 'winter', snow: 0.5, cover: 0.8 }
  still('day.png', 960, 600, 1, { n: 74, at: 0.74, sky: spring })
  still('card.png', 600, 315, 2, { n: 74, at: 0.55, sky: spring })
  still('night.png', 1200, 760, 1, { n: show.life.homes.length, at: 0.62, sky: winter, dusk: true })
  return dist
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(fileURLToPath(build()))
