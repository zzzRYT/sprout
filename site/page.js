/* Turns how far the page is scrolled into a moment of the town, and shows what the worker (town.js) draws of it. */
import { latest } from './release.mjs'

const $ = id => document.getElementById(id)
const stage = $('stage'), story = $('story'), canvas = $('town'), context = canvas.getContext('2d', { alpha: false })
const still = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v)), smooth = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t

// ---- the acts: how many screens each is long, and what the town is like `t` of the way through it

const SEASONS = ['spring', 'summer', 'autumn', 'winter'], WEEK = 74, DAY = 19, MONTH = 294
const sky = (from, to = from, part = 0, more) => ({ from, to, mix: part, rain: 0, snow: 0, cover: 0, wet: 0, ...more })
const SPRING = sky('spring')
function year(t) {
  const x = clamp(t * 4.1 - 0.35, 0, 3), i = Math.min(2, Math.floor(x)), part = x >= 3 ? 1 : smooth(clamp((x - i - 0.5) * 2)), cold = i === 2 ? part : 0
  const wet = clamp(1 - Math.abs(x - 1.2) * 5)
  return { season: part > 0.5 ? i + 1 : i, sky: sky(SEASONS[i], SEASONS[i + 1], part, { rain: wet * 0.8, wet, cover: cold * 0.8, snow: cold * 0.6 }) }
}
const ACTS = {
  hero: { long: 0.9, at: 0.74, town: () => ({ n: WEEK }) },
  field: { long: 1, at: 0.66, town: t => ({ n: t < 0.45 ? 0 : 1 }) },
  habits: { long: 1.6, at: 0.6, town: t => ({ n: Math.round(mix(1, DAY, clamp(t * 1.1))) }) },
  // These three stand clear of each other on any screen.
  why: { long: 1.3, at: 0.66, signs: [26, 5, 32], town: t => ({ n: Math.round(mix(DAY, 34, clamp(t * 4))) }) },
  month: { long: 1.7, at: 0.62, far: true, town: t => ({ n: Math.round(mix(34, MONTH, clamp(t * 1.15) ** 1.4)) }) },
  seasons: { long: 2.3, at: 0.62, far: true, town: t => ({ n: MONTH, ...year(t) }) },
  rest: { long: 1.8, at: 0.66, town: t => ({ n: MONTH, dusk: true, resting: t > 0.3 && t < 0.68 }) },
}
const names = Object.keys(ACTS), total = names.reduce((sum, name) => sum + ACTS[name].long, 0)
const sections = Object.fromEntries([...$('acts').children].map(s => [s.dataset.act, s]))

let act = '', moment = null
function look() {
  const screen = stage.clientHeight, y = clamp((scrollY - story.offsetTop) / screen, 0, total)
  let from = 0, name = names[0]
  for (const next of names) { name = next; if (y < from + ACTS[next].long) break; from += ACTS[next].long }
  const now = ACTS[name], t = clamp((y - from) / now.long)
  moment = { at: now.at, far: !!now.far, signs: now.signs || [], sky: SPRING, dusk: false, resting: false, ...now.town(t) }
  const open = smooth(clamp((y - 0.12) / (ACTS.hero.long - 0.12)))
  if (name === 'hero') moment.at = mix(now.at, ACTS.field.at, open)
  stage.style.setProperty('--open', open.toFixed(4))
  stage.style.setProperty('--part', (y / total).toFixed(4))
  if (name !== act) {
    act = name
    for (const [key, section] of Object.entries(sections)) section.classList.toggle('on', key === name)
    stage.dataset.act = name
    stage.classList.toggle('dark', moment.dusk)
  }
  if (moment.season !== undefined) [...$('seasons').children].forEach((s, i) => s.classList.toggle('on', i === moment.season))
}

// ---- the picture

/* One pixel of the town is a whole number of the screen's. `far` steps back for the month. */
function size() {
  const w = stage.clientWidth, h = stage.clientHeight, dots = devicePixelRatio || 1, unit = Math.max(w / 720, Math.min(h / 450, 1.35)) * (moment.far ? 0.7 : 1)
  const scale = Math.max(1, Math.round(unit * dots), Math.ceil(Math.sqrt(w * h * dots * dots / 1.4e6)))
  return { w: Math.ceil(w * dots / scale), h: Math.ceil(h * dots / scale), scale }
}
let homes = null, habits = null, buffer = null, shown = 0, waiting = false, asleep = true, turn = 0, signs = []
const worker = new Worker('engine.js')
worker.onerror = () => { stage.classList.remove('live'); asleep = true; worker.onmessage = null } // the poster stays

function ask() {
  if (asleep || waiting) return
  waiting = true
  turn++
  const { at, n, sky, dusk, resting } = moment
  worker.postMessage({ ...size(), at, n, sky, dusk, resting, signs: moment.signs, reduce: still.matches, buffer }, buffer ? [buffer] : [])
  buffer = null
}
worker.onmessage = ({ data }) => {
  if (data.homes) { ({ homes, habits } = data); return }
  const { w, h, scale, n, busy, cost, pixels } = data, dots = devicePixelRatio || 1
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  if (scale !== shown) {
    canvas.style.width = w * scale / dots + 'px'
    canvas.style.height = h * scale / dots + 'px'
    // Stepping back is seen; coming closer would show the edges of the picture.
    if (shown > scale && !still.matches) canvas.animate([{ scale: shown / scale }, { scale: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.2,1)' })
    canvas.style.transformOrigin = `50% ${moment.at * 100}%`
    shown = scale
  }
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0)
  buffer = pixels
  stage.classList.add('live')
  tell(n)
  point(data, scale / dots)
  waiting = false
  if (still.matches && !busy) return
  // A town at rest moves twenty times a second, one that is scrolled or built sixty.
  const mine = ++turn // whatever asks first is the only one to
  setTimeout(() => requestAnimationFrame(() => { if (mine === turn) ask() }), busy ? 0 : Math.max(0, 34 - cost))
}

// ---- what is written on it

let told = ''
function tell(n) {
  const home = homes[n - 1], text = !n ? '광장 하나' : `${home.day}일째 · 건물 ${n}채 · 주민 ${2 * homes.slice(0, n).filter(h => h.house).length}명`
  if (text === told) return
  told = text
  $('count').textContent = text
  canvas.setAttribute('aria-label', 'Sprout 마을. ' + text)
  const list = $('journal').querySelector('ul')
  if (!list.children.length) list.append(...habits.map(([name, leads]) => {
    const row = document.createElement('li')
    row.innerHTML = '<b></b><em></em><span></span>'
    row.children[0].textContent = name
    row.children[2].textContent = leads
    return row
  }))
  if (home) home.habits.forEach((amount, i) => { list.children[i].children[1].textContent = amount })
}
function point({ signs: places }, unit) {
  const list = moment.signs
  while (signs.length < list.length) signs.push($('signs').appendChild(document.createElement('p')))
  signs.forEach((sign, i) => {
    const place = places[i], home = homes[list[i]]
    sign.classList.toggle('on', !!place && !!home)
    if (!place || !home) return
    if (sign.dataset.of !== home.name) { sign.dataset.of = home.name; sign.innerHTML = '<b></b><span></span>'; sign.children[0].textContent = home.name; sign.children[1].textContent = home.why }
    const half = sign.offsetWidth / 2, x = place[0] * unit, held = clamp(x, half + 8, stage.clientWidth - half - 8)
    sign.style.transform = `translate(${Math.round(held - half)}px, ${Math.round(place[1] * unit - sign.offsetHeight - 14)}px)`
    sign.style.setProperty('--stem', Math.round(x - held + half) + 'px')
  })
}

// ---- moving through it

let playing = 0
function stop() { cancelAnimationFrame(playing); playing = 0; $('play').textContent = '자동 재생' }
function play() {
  const end = story.offsetTop + total * stage.clientHeight
  let last = performance.now(), y = scrollY >= end - 2 ? 0 : scrollY
  $('play').textContent = '멈추기'
  const step = now => {
    y += Math.min(50, now - last) / 1000 * stage.clientHeight / 4.2
    last = now
    scrollTo({ top: Math.min(y, end), behavior: 'instant' })
    if (y < end) playing = requestAnimationFrame(step); else stop()
  }
  playing = requestAnimationFrame(step)
}
$('play').onclick = () => playing ? stop() : play()
$('enter').onclick = () => scrollTo({ top: story.offsetTop + (ACTS.hero.long + 0.1) * stage.clientHeight, behavior: still.matches ? 'instant' : 'smooth' })
for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, event => { if (playing && event.target !== $('play')) stop() }, { passive: true })

story.style.height = `calc(${total} * 100svh + 100lvh)`
$('clock').textContent = new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
const changed = () => { look(); ask() }
addEventListener('scroll', changed, { passive: true })
addEventListener('resize', changed)
still.addEventListener('change', changed)
look()
new IntersectionObserver(([{ isIntersecting }]) => { asleep = !isIntersecting; ask() }).observe(stage)

latest().then(({ status, url, notes }) => {
  $('status').textContent = status
  if (!url) return
  for (const link of document.querySelectorAll('[data-get]')) { link.href = url; link.hidden = false }
  $('notes').textContent = notes
  $('release').hidden = false
})
