import type { Point, Shape } from '@astral/core'
import { definePattern, lineWeight } from './pattern'

function stroke(x1: number, y1: number, x2: number, y2: number, weight: number): Shape {
  return { kind: 'line', x1, y1, x2, y2, weight }
}

// Decorative bars and matrix cells use the seeded stream. Neither carries a payload.
export const barcode = definePattern({
  id: 'barcode',
  name: '条形码',
  count: 64,
  parameters: {
    barHeight: { min: 20, max: 420, default: 224 },
    barFill: { min: 10, max: 96, default: 90 },
    guardEvery: { min: 2, max: 80, default: 32, integer: true },
  },
  presets: {
    ticket: ['票根短码', { count: 48, barHeight: 108, guardEvery: 12 }],
    archive: ['档案窄条', { count: 104, barHeight: 308, barFill: 68, guardEvery: 26 }],
    pillar: ['粗柱序列', { count: 20, barHeight: 392, guardEvery: 5 }],
    ladder: ['横置条带', { count: 36, barHeight: 184, angle: 90, guardEvery: 6 }],
  },
  draw({ count, barHeight, barFill, guardEvery }, i, random) {
    const pitch = 480 / count
    const x = (i + 0.5) * pitch - 240
    const width = ((1 + Math.floor(random() * 4)) * pitch * barFill) / 400
    const guard = i % guardEvery === 0 || i === count - 1
    return [stroke(x, -barHeight / 2, x, barHeight * (guard ? 0.5 : 0.39), width)]
  },
})

function cell(x: number, y: number, count: number, ink: boolean) {
  // Frame three corners with hollow squares and a clear one-cell gutter.
  const side = count >= 21 ? 7 : count >= 14 ? 5 : count >= 10 ? 3 : 0
  if (!side) return (x === 0 && y === 0) || ink
  const right = count - 1 - x
  const bottom = count - 1 - y
  if (right <= side && bottom <= side) return ink
  const u = Math.min(x, right)
  const v = Math.min(y, bottom)
  if (u > side || v > side) return ink
  const inset = Math.min(u, v, side - 1 - u, side - 1 - v)
  return inset === 0 || inset >= 2
}

export const mockCode = definePattern({
  id: 'mock-code',
  name: '模拟编码',
  count: 29,
  maxCount: 44,
  parameters: {
    codeDensity: { min: 5, max: 95, default: 48 },
    codeGap: { min: 0, max: 70, default: 8 },
  },
  presets: {
    chip: ['方芯印记', { count: 15, codeDensity: 60, codeGap: 0 }],
    dust: ['稀疏像素', { count: 37, codeDensity: 23, codeGap: 18 }],
    cross: ['十字孔阵', { count: 24, codeDensity: 88, codeGap: 26 }],
    slant: ['斜列密文', { count: 19, angle: 45, radius: 176, codeGap: 4 }],
  },
  draw({ count, codeDensity, codeGap }, row, random) {
    const pitch = 448 / count
    const side = pitch * (1 - codeGap / 100)
    const y = (row + 0.5) * pitch - 224
    const shapes: Shape[] = []
    for (let col = 0; col < count; col++) {
      if (!cell(col, row, count, random() * 100 < codeDensity)) continue
      const x = (col + 0.5) * pitch - 224
      shapes.push(stroke(x - side / 2, y, x + side / 2, y, side))
    }
    return shapes
  },
})

// Sample a procedural intensity field in normalized character coordinates.
function tone(field: number, x: number, y: number) {
  const r = Math.hypot(x, y)
  switch (field) {
    case 1:
      return 0.5 + 0.5 * Math.cos(r * 14)
    case 2:
      return 0.5 + 0.5 * Math.cos(x * 9) * Math.cos(y * 9)
    case 3:
      return r > 0.92 ? 0 : 0.3 + Math.sqrt(0.92 ** 2 - r ** 2) * 0.65 - (x + y) * 0.2
    default:
      return 0.5 + 0.5 * Math.cos(3 * Math.atan2(y, x) - 12 * r)
  }
}

// A small stroke alphabet keeps the exported symbols editable without a font.
function glyph(cx: number, cy: number, size: number, value: number): Shape[] {
  const r = size * 0.32
  const w = size * 0.1
  const dash = (y: number) => stroke(cx - r, y, cx + r, y, w)
  const ring = (weight: number): Shape => ({ kind: 'circle', cx, cy, r, weight })
  const dot = (radius: number): Shape => ({ kind: 'dot', cx, cy, r: radius })
  if (value < 0.14) return [dot(w * 0.75)] // .
  if (value < 0.28) return [dash(cy)] // -
  if (value < 0.42) return [dash(cy), stroke(cx, cy - r, cx, cy + r, w)] // +
  if (value < 0.56)
    return [stroke(cx - r, cy - r, cx + r, cy + r, w), stroke(cx + r, cy - r, cx - r, cy + r, w)] // x
  if (value < 0.7) return [ring(w)] // O
  if (value < 0.85) return [ring(w), stroke(cx - r, cy + r, cx + r, cy - r, w)] // 0
  return [-1, 1].map((sign) => ({
    // 8
    kind: 'circle',
    cx,
    cy: cy + sign * r * 0.52,
    r: r * 0.54,
    weight: w * 1.45,
  }))
}

export const ascii = definePattern({
  id: 'ascii',
  name: 'ASCII',
  count: 23,
  maxCount: 32,
  parameters: {
    glyphField: { min: 1, max: 4, default: 1, integer: true },
    glyphScale: { min: 20, max: 120, default: 100 },
    glyphContrast: { min: 10, max: 200, default: 100 },
  },
  presets: {
    echo: ['字符回声', { count: 31, glyphContrast: 140, glyphScale: 110 }],
    plaid: ['字符格波', { count: 19, glyphField: 2, glyphScale: 110 }],
    globe: ['明暗球面', { count: 30, glyphField: 3, glyphContrast: 120 }],
    vortex: ['螺旋字阵', { count: 25, glyphField: 4, glyphContrast: 148 }],
  },
  draw({ count, glyphField, glyphScale, glyphContrast }, row) {
    const pitch = 460 / count
    const y = (row + 0.5) * pitch - 230
    const shapes: Shape[] = []
    for (let col = 0; col < count; col++) {
      const x = (col + 0.5) * pitch - 230
      const brightness = tone(glyphField, x / 230, y / 230)
      const value = 0.5 + ((brightness - 0.5) * glyphContrast) / 100
      shapes.push(...glyph(x, y, (pitch * glyphScale) / 100, value))
    }
    return shapes
  },
})

function profile(n: number, twist: number, depth: number, t: number): Point[] {
  const offset = (t - 0.5) * depth
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n + (t * twist * Math.PI) / 180
    return { x: 154 * Math.sin(a) + 0.8 * offset, y: -154 * Math.cos(a) - 0.6 * offset }
  })
}

export const extrusion = definePattern({
  id: 'extrusion',
  name: '矢量挤出',
  count: 18,
  maxCount: 80,
  parameters: {
    facetCount: { min: 3, max: 20, default: 6, integer: true },
    extrudeDepth: { min: 10, max: 300, default: 212 },
    twistAngle: { min: -180, max: 180, default: 36 },
    weight: lineWeight(2),
  },
  presets: {
    frame: ['方框透视', { count: 2, facetCount: 4, twistAngle: 0, angle: 45, weight: 5 }],
    prism: ['三棱线束', { count: 9, facetCount: 3, twistAngle: 0, weight: 3 }],
    spring: ['扭转弹簧', { count: 30, facetCount: 5, twistAngle: -152, extrudeDepth: 136 }],
    tube: ['多面长管', { count: 12, facetCount: 16, twistAngle: 12, extrudeDepth: 248 }],
  },
  draw({ count, facetCount, twistAngle, extrudeDepth, weight }, i) {
    const points = profile(facetCount, twistAngle, extrudeDepth, i / (count - 1))
    return [{ kind: 'polyline', points: [...points, points[0]!], weight }]
  },
  connect(sections) {
    return sections.flatMap((section, i) => {
      const next = sections[i + 1]
      if (section.kind !== 'polyline' || next?.kind !== 'polyline') return [section]
      const edges = section.points.slice(0, -1).map(({ x, y }, k) => {
        const end = next.points[k]!
        return stroke(x, y, end.x, end.y, section.weight)
      })
      return [section, ...edges]
    })
  },
})
