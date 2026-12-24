/* global PointerEvent, WheelEvent, Element, SVGSVGElement */
import { computed, ref } from 'vue'
import { catalog } from '@astral/generators'
import { stop } from './motion'
import type { useBook } from './book'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
type Drag = {
  kind: string
  pointer: number
  startX: number
  startY: number
  x: number
  y: number
  cx: number
  cy: number
  ratio: number
  radius: number
  panX: number
  panY: number
}

export function useSurface(book: ReturnType<typeof useBook>, turn: (dir: number) => void) {
  const zoom = ref(1),
    panX = ref(0),
    panY = ref(0),
    hand = ref(false),
    space = ref(false)
  const transform = computed(
    () => 'translate(' + panX.value + 'px,' + panY.value + 'px) scale(' + zoom.value + ')',
  )
  let drag: Drag | undefined
  function fit() {
    zoom.value = 1
    panX.value = panY.value = 0
  }
  function scale(ratio: number) {
    zoom.value = clamp(zoom.value * ratio, 0.25, 6)
  }
  function cancel() {
    if (drag) book.endEdit()
    drag = undefined
    space.value = false
  }
  function down(e: PointerEvent) {
    if (e.button > 1 || !e.isPrimary) return
    stop()
    const surface = e.currentTarget as Element
    const atlas = surface.id === 'art'
    const target = e.target as Element
    const kind = atlas
      ? e.pointerType === 'touch'
        ? 'swipe'
        : 'r'
      : hand.value || space.value || e.button === 1
        ? 'pan'
        : target.getAttribute('data-drag')
    if (!atlas && globalThis.document.activeElement instanceof globalThis.HTMLElement)
      globalThis.document.activeElement.blur()
    if (!kind || (book.active.locked && kind !== 'swipe' && kind !== 'pan')) return
    const svg = surface.querySelector<SVGSVGElement>('svg')!
    const box = svg.getBoundingClientRect()
    const unit = svg.viewBox.baseVal
    const ratio = Math.max(unit.width / box.width, unit.height / box.height)
    const { x = 0, y = 0, radius = 240 } = book.currentFile.parameters
    drag = {
      kind,
      pointer: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x,
      y,
      radius,
      ratio,
      cx: box.left + box.width / 2 + x / ratio,
      cy: box.top + box.height / 2 + y / ratio,
      panX: panX.value,
      panY: panY.value,
    }
    surface.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return
    const { kind, startX, startY, x, y, cx, cy, ratio, radius } = drag
    const dx = e.clientX - startX,
      dy = e.clientY - startY
    const snap = (v: number) =>
      Math.round(v * (e.shiftKey ? 0.25 : 2.5)) / (e.shiftKey ? 0.25 : 2.5)
    if (kind === 'pan') {
      panX.value = drag.panX + dx
      panY.value = drag.panY + dy
    } else if (kind === 'xy') {
      book.edit('x', clamp(snap(x + dx * ratio), -320, 320), true)
      book.edit('y', clamp(snap(y + dy * ratio), -320, 320), true)
    } else if (kind === 'r') {
      const r =
        radius +
        ratio * (Math.hypot(e.clientX - cx, e.clientY - cy) - Math.hypot(startX - cx, startY - cy))
      book.edit('radius', clamp(snap(r), 20, 320), true)
    } else if (kind === 'angle') {
      const a = (Math.atan2(e.clientX - cx, cy - e.clientY) * 180) / Math.PI
      book.edit('angle', e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a), true)
    }
  }
  function up(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return
    const { kind, startX, startY } = drag
    drag = undefined
    book.endEdit()
    if (kind === 'swipe' && e.type === 'pointerup') {
      const dx = e.clientX - startX,
        dy = e.clientY - startY
      if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) turn(dx < 0 ? 1 : -1)
    }
  }
  function wheel(e: WheelEvent) {
    if (!e.deltaY) return
    stop()
    if ((e.currentTarget as Element).id === 'art') {
      const { generatorId, parameters } = book.currentFile
      const { min, max } = catalog.get(generatorId)!.parameters.count
      book.edit('count', clamp(parameters.count! - Math.sign(e.deltaY), min, max))
    } else scale(e.deltaY < 0 ? 1.1 : 1 / 1.1)
  }
  return {
    zoom,
    transform,
    hand,
    space,
    fit,
    scale,
    cancel,
    events: {
      pointerdown: down,
      pointermove: move,
      pointerup: up,
      pointercancel: up,
      lostpointercapture: up,
    },
    wheel,
  }
}
