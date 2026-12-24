/* global Element,HTMLElement,SVGSVGElement,SVGGElement,SVGGeometryElement,Keyframe,Animation,DOMRect */
import { computed, nextTick, ref, watch } from 'vue'
import { presentation } from './catalog-meta'
import { cue } from './sound'
export { cue }

type Level = 'full' | 'light' | 'off'
const preference = ref<Level>('full')
export const reduced = ref(false)
try {
  const saved = globalThis.localStorage.getItem('ag-web-motion')
  if (saved === 'light' || saved === 'off') preference.value = saved
} catch {
  // Storage can be unavailable on file URLs.
}
export const level = computed({
  get: () => (reduced.value ? 'off' : preference.value),
  set: (value: Level) => {
    preference.value = value
    try {
      globalThis.localStorage.setItem('ag-web-motion', value)
    } catch {
      // Session only.
    }
  },
})
export const full = computed(() => level.value === 'full')
const running = new Set<Animation>()
let generation = 0
const query = <T extends Element = HTMLElement>(selector: string) =>
  globalThis.document.querySelector<T>(selector)

export function connectMotion() {
  const system = globalThis.matchMedia('(prefers-reduced-motion: reduce)')
  const sync = () => {
    reduced.value = system.matches
  }
  sync()
  system.addEventListener('change', sync)
  const unwatch = watch(
    level,
    (value) => {
      stop()
      globalThis.document.body.dataset.motion = value
    },
    { immediate: true, flush: 'sync' },
  )
  return () => {
    system.removeEventListener('change', sync)
    unwatch()
    stop()
    delete globalThis.document.body.dataset.motion
  }
}

export function stop() {
  generation++
  for (const anim of running) anim.cancel()
  running.clear()
  query('#board')?.classList.remove('flying')
  globalThis.document.querySelectorAll('.outgoing,.ghost').forEach((el) => el.remove())
}

export function play(
  el: Element | null,
  frames: Keyframe[],
  duration: number,
  delay = 0,
  easing = 'cubic-bezier(.22,.78,.2,1)',
) {
  if (!el?.animate || level.value === 'off') return
  if (!full.value) {
    frames = [{ opacity: 0 }, { opacity: 1 }]
    duration = 130
    delay = 0
  }
  const anim = el.animate(frames, { duration, delay, easing, fill: 'backwards' })
  running.add(anim)
  const release = () => running.delete(anim)
  anim.finished.then(release, release)
  return anim
}

export function fade(el: Element | null, duration = 160, delay = 0) {
  return play(el, [{ opacity: 0 }, { opacity: 1 }], duration, delay)
}

function transient(node: Element, anim: Animation | undefined) {
  const remove = () => node.remove()
  if (anim) anim.finished.then(remove, remove)
  else remove()
}

function title(el: Element | null, delay: number, reverse = false) {
  const frames = [
    { opacity: 0, transform: 'translateY(.38em)', filter: 'blur(.1em)' },
    { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' },
  ]
  play(
    el,
    reverse ? frames.reverse() : frames,
    reverse ? 175 : 350,
    delay,
    reverse ? 'ease-in' : 'cubic-bezier(.22,1,.36,1)',
  )
}

function trace(el: SVGGeometryElement, delay: number, dir = 1, duration = 245) {
  const length = Math.ceil(el.getTotalLength()) || 1
  play(
    el,
    [
      { strokeDasharray: length, strokeDashoffset: dir * length, opacity: 0 },
      { strokeDasharray: length, strokeDashoffset: 0, opacity: 1 },
    ],
    duration,
    delay,
  )
}

// Keep the Vue-owned image intact. Animate a temporary copy in rows to bound
// the number of simultaneous animations even for a 46-by-46 matrix.
function rows(layer: SVGGElement, count: number) {
  const clone = layer.cloneNode(false) as SVGGElement
  clone.classList.add('ghost')
  clone.removeAttribute('data-active')
  clone.removeAttribute('id')
  clone.setAttribute('aria-hidden', 'true')
  clone.style.pointerEvents = 'none'
  const dots = Array.from(layer.children)
  for (let i = 0; i < dots.length; i += count) {
    const row = globalThis.document.createElementNS('http://www.w3.org/2000/svg', 'g')
    for (const dot of dots.slice(i, i + count)) row.append(dot.cloneNode(true))
    row.style.transformBox = 'fill-box'
    row.style.transformOrigin = 'center'
    clone.append(row)
  }
  layer.after(clone)
  transient(clone, play(layer, [{ opacity: 0 }, { opacity: 0 }], 585))
  return clone.children
}

function reveal(svg: SVGSVGElement, dir: number) {
  const layer = svg.querySelector<SVGGElement>('g[data-active="true"][data-generator]')
  if (!layer) return
  const { entrance } = presentation(layer.dataset.generator!)
  const dense = entrance === 'rows' || layer.childElementCount > 160
  const parts = dense
    ? rows(
        layer,
        Math.max(Number(layer.dataset.count) || 1, Math.ceil(layer.childElementCount / 64)),
      )
    : layer.children
  Array.from(parts).forEach((part, i) => {
    const rank = dir < 0 ? parts.length - 1 - i : i
    const delay = 125 + (rank * 227) / parts.length
    if (
      !dense &&
      (entrance === 'rings' ||
        entrance === 'outward' ||
        part.localName === 'polyline' ||
        part.localName === 'polygon')
    ) {
      // Reverse the stagger, never the inner-to-outer stroke.
      trace(part as SVGGeometryElement, delay, entrance === 'outward' ? 1 : dir)
      if (entrance === 'rings') play(part, [{ scale: '.62' }, { scale: '1' }], 240, delay)
    } else if (dense || entrance !== 'spin') {
      play(
        part,
        [
          { opacity: 0, scale: dense ? '.45' : '1.13' },
          { opacity: 1, scale: '1' },
        ],
        220,
        delay,
      )
    } else {
      play(
        part,
        [
          { opacity: 0, rotate: -dir * 32 + 'deg', scale: '.78' },
          { opacity: 1, rotate: '0deg', scale: '1' },
        ],
        245,
        delay,
      )
    }
  })
}

// Temporary SVGs must not shadow the next plate's paint server IDs.
function retire(copy: Element) {
  copy.setAttribute('aria-hidden', 'true')
  copy.removeAttribute('id')
  copy.querySelectorAll('[id]').forEach((el) => {
    el.id = 'out-' + el.id
  })
  copy.querySelectorAll('[fill^="url(#"],[stroke^="url(#"]').forEach((el) => {
    for (const key of ['fill', 'stroke']) {
      const old = el.getAttribute(key)
      if (old?.startsWith('url(#')) el.setAttribute(key, old.replace('url(#', 'url(#out-'))
    }
  })
}

export function turn(old: SVGSVGElement, dir: number) {
  stop()
  void cue('turn')
  const svg = query<SVGSVGElement>('#art > svg')
  if (!svg || !full.value) {
    fade(svg)
    return
  }
  retire(old)
  old.classList.add('outgoing')
  svg.after(old)
  transient(
    old,
    play(
      old,
      [
        { opacity: 1 },
        { opacity: 0.21, offset: 0.55 },
        { opacity: 0, scale: '.88', rotate: -dir * 9 + 'deg' },
      ],
      235,
    ),
  )
  fade(svg, 145, 78)
  play(
    query('#count'),
    [
      { opacity: 0, translate: '0 ' + dir * 14 + 'px' },
      { opacity: 1, translate: '0 0' },
    ],
    245,
  )
  ;['#folio', '#name', '#note'].forEach((selector, i) => title(query(selector), 82 + i * 69))
  const frame = svg.querySelector('.decoration')
  frame?.querySelectorAll('path').forEach((p) => trace(p, 100, dir, 265))
  play(
    frame,
    [
      { rotate: dir * 12 + 'deg', scale: '.92', opacity: 0.1 },
      { rotate: '0deg', scale: '1', opacity: 1 },
    ],
    360,
    90,
  )
  reveal(svg, dir)
}

export const rect = (el: Element) => el.getBoundingClientRect()

function fly(el: Element, from: DOMRect, to: DOMRect, scale: number, delay: number) {
  if (!from.width || !to.width || !Number.isFinite(scale)) return
  const x = from.x + from.width / 2 - to.x - to.width / 2
  const y = from.y + from.height / 2 - to.y - to.height / 2
  return play(
    el,
    [
      { translate: x + 'px ' + y + 'px', scale: String(scale) },
      { translate: '0 0', scale: '1' },
    ],
    505,
    delay,
    'cubic-bezier(.65,0,.19,1)',
  )
}

export function overlay(el: HTMLElement) {
  const box = rect(el)
  const clone = el.cloneNode(true) as HTMLElement
  clone.classList.add('ghost')
  clone.inert = true
  clone.setAttribute('aria-hidden', 'true')
  const originals = [el, ...el.querySelectorAll('*')]
  ;[clone, ...clone.querySelectorAll('*')].forEach((node, i) => {
    node.removeAttribute('id')
    if (!(node instanceof globalThis.HTMLElement)) return
    const style = globalThis.getComputedStyle(originals[i]!)
    for (const key of [
      'font',
      'display',
      'padding',
      'margin',
      'height',
      'width',
      'overflow',
      'letter-spacing',
      'line-height',
      'gap',
      'align-items',
      'border',
      'background-color',
      'color',
      'flex',
      'max-width',
      'min-height',
    ])
      node.style.setProperty(key, style.getPropertyValue(key))
  })
  Object.assign(clone.style, {
    position: 'fixed',
    top: box.top + 'px',
    left: box.left + 'px',
    width: box.width + 'px',
    height: box.height + 'px',
    pointerEvents: 'none',
    margin: 0,
    zIndex: 6,
  })
  globalThis.document.body.append(clone)
  ;[clone, ...clone.querySelectorAll('*')].forEach((node, i) => {
    node.scrollTop = originals[i]!.scrollTop
  })
  return clone
}

function unit(svg: SVGSVGElement) {
  const box = rect(svg)
  return Math.min(box.width / svg.viewBox.baseVal.width, box.height / svg.viewBox.baseVal.height)
}

export async function shift(entering: boolean, swap: () => void) {
  stop()
  void cue(entering ? 'enter' : 'back')
  const current = generation
  const atlas = '#art > svg',
    board = '#board',
    plate = '#count',
    caption = '#caption small'
  const source = query<SVGSVGElement>(entering ? atlas : board)
  const from = source && rect(source)
  const before = source && unit(source)
  const number = query(entering ? plate : caption)
  const numBox = number && rect(number)
  if (full.value) {
    if (entering) {
      const lead = query('.ap-lead')
      if (lead) {
        const clone = overlay(lead)
        clone.querySelectorAll('h1 > *').forEach((el, i) => title(el, i * 42, true))
        transient(clone, play(clone, [{ opacity: 1 }, { opacity: 0 }], 245, 65))
      }
    } else {
      globalThis.document
        .querySelectorAll<HTMLElement>('#workspace > aside:not([hidden])')
        .forEach((side) => {
          const clone = overlay(side)
          transient(
            clone,
            play(
              clone,
              [
                { opacity: 1 },
                { opacity: 0, translate: (side.id === 'left' ? '-' : '') + '80px 0' },
              ],
              215,
            ),
          )
        })
    }
  }
  swap()
  await nextTick()
  if (generation !== current) return
  const dest = query<SVGSVGElement>(entering ? board : atlas)
  if (!dest || !full.value || !from || !before) {
    fade(dest)
    return
  }
  const anim = fly(dest, from, rect(dest), before / unit(dest), 95)
  if (entering) {
    if (anim) {
      dest.classList.add('flying')
      anim.finished.then(
        () => dest.classList.remove('flying'),
        () => {},
      )
    }
    globalThis.document.querySelectorAll('#workspace > aside:not([hidden])').forEach((side) =>
      play(
        side,
        [
          { clipPath: 'inset(50% 0)', opacity: 0 },
          { clipPath: 'inset(0)', opacity: 1 },
        ],
        290,
        288,
      ),
    )
    globalThis.document.querySelectorAll('#params details,#library .row').forEach((el, i) =>
      play(
        el,
        [
          { opacity: 0, translate: '0 7px' },
          { opacity: 1, translate: '0 0' },
        ],
        175,
        430 + (i % 8) * 19,
      ),
    )
    fade(query('#studio header'), 220, 160)
  } else {
    globalThis.document
      .querySelectorAll('.ap-lead h1 > *')
      .forEach((el, i) => title(el, 235 + 70 * i))
    fade(query('.ap-lead [aria-live]'), 260, 390)
    fade(query('.ap-controls'), 225, 435)
  }
  const next = query(entering ? caption : plate)
  if (numBox?.width && next) fly(next, numBox, rect(next), numBox.width / rect(next).width, 100)
}

export async function view(mode: number, swap: () => void) {
  stop()
  const current = generation
  const svg =
    query<SVGSVGElement>('#studio:not([hidden]) #board') ?? query<SVGSVGElement>('#art > svg')
  const old =
    mode !== 0 && full.value
      ? (svg?.querySelector('.decoration')?.cloneNode(true) as SVGGElement | undefined)
      : null
  swap()
  await nextTick()
  if (current !== generation || !svg) return
  if (!full.value) {
    fade(svg)
    return
  }
  if (old) {
    retire(old)
    old.classList.add('ghost')
    old.style.pointerEvents = 'none'
    svg.prepend(old)
    transient(old, play(old, [{ opacity: 1 }, { opacity: 0 }], 300))
  }
  if (mode === 1) {
    svg.querySelectorAll('.guides path').forEach((p) => trace(p as SVGGeometryElement, 0, 1, 430))
    svg.querySelectorAll('.guides rect,.guides circle').forEach((c) => fade(c, 210, 205))
  } else fade(svg.querySelector('.decoration') || svg, 300)
}
