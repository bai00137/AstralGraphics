import type { Point, Shape } from '@astral/core'
import { definePattern, lineWeight } from './pattern'

const origin = { x: 0, y: 0 }
const sides = { min: 3, max: 12, default: 6, integer: true }

// Angles start at twelve o'clock and increase clockwise.
function polar(center: Point, radius: number, degrees: number): Point {
  const angle = (degrees * Math.PI) / 180
  return { x: center.x + radius * Math.sin(angle), y: center.y - radius * Math.cos(angle) }
}

function outline(vertices: Point[], weight: number): Shape {
  return { kind: 'polyline', weight, points: [...vertices, vertices[0]!] }
}

function polygon(center: Point, r: number, n: number, rotation: number, weight: number) {
  const phase = n === 4 ? rotation + 45 : rotation
  return outline(
    Array.from({ length: n }, (_, i) => polar(center, r, phase + (360 * i) / n)),
    weight,
  )
}

export const polygonGrid = definePattern({
  id: 'polygon-grid',
  name: '多边形网格',
  count: 9,
  maxCount: 40,
  parameters: {
    sides,
    cellScale: { min: 10, max: 100, default: 86 },
    stagger: { min: 0, max: 100, default: 50 },
    weight: lineWeight(2.5),
  },
  presets: {
    honeycomb: ['蜂巢拼接', { count: 12, cellScale: 100, weight: 2 }],
    facets: ['三角切片', { count: 7, sides: 3, cellScale: 82, weight: 6 }],
    tiles: ['八角砖', { count: 6, sides: 8, stagger: 0, cellScale: 92, weight: 8 }],
    lattice: ['错位方砖', { count: 9, sides: 4, cellScale: 64, weight: 4 }],
  },
  draw(p, row) {
    const shift = p.stagger / 100
    const pitch = 480 / (p.count + shift)
    const mid = (p.count - 1) / 2
    // A vertical hexagon has width √3 r, with successive rows 1.5 r apart.
    const width = p.sides === 6 ? Math.sqrt(3) : p.sides === 4 ? Math.SQRT2 : 2
    const r = (pitch * p.cellScale) / (100 * width)
    const y = (row - mid) * pitch * (p.sides === 6 ? Math.sqrt(3) / 2 : 1)
    return Array.from({ length: p.count }, (_, col) => {
      const x = (col - mid + ((row % 2) - 0.5) * shift) * pitch
      return polygon({ x, y }, r, p.sides, 0, p.weight)
    })
  },
})

export const basicShapes = definePattern({
  id: 'basic-shapes',
  name: '常见图形',
  count: 6,
  minCount: 1,
  maxCount: 48,
  parameters: {
    shapeType: { min: 0, max: 5, default: 0, integer: true },
    orbit: { min: 5, max: 90, default: 50 },
    weight: lineWeight(6),
  },
  presets: {
    disk: ['单圆轮廓', { count: 1, weight: 12 }],
    triangle: ['正三角形', { count: 1, shapeType: 1, y: 60, weight: 10 }],
    square: ['正方形', { count: 1, shapeType: 2, radius: 300, weight: 8 }],
    bloom: ['菱形花冠', { count: 12, shapeType: 5, orbit: 58, weight: 4 }],
  },
  draw({ shapeType, count, orbit, weight }, i) {
    const angle = (360 * i) / count
    const distance = count === 1 ? 0 : (240 * orbit) / 100
    const r = 240 - distance
    const center = polar(origin, distance, angle)
    if (shapeType === 0) return [{ kind: 'circle', cx: center.x, cy: center.y, r, weight }]
    if (shapeType === 5) {
      const points = Array.from({ length: 4 }, (_, j) =>
        polar(center, j % 2 ? r / 2 : r, angle + 90 * j),
      )
      return [outline(points, weight)]
    }
    return [polygon(center, r, shapeType + 2, angle, weight)]
  },
})

export const nestedShapes = definePattern({
  id: 'nested-shapes',
  name: '嵌套图形',
  count: 24,
  parameters: {
    sides: { ...sides, default: 4 },
    twist: { min: -90, max: 90, default: 5 },
    innerRatio: { min: 1, max: 90, default: 12 },
    weight: lineWeight(3),
  },
  presets: {
    tunnel: ['六角隧道', { sides: 6, twist: 0, count: 12, weight: 6 }],
    helix: ['旋转三角', { sides: 3, twist: -7, count: 27, weight: 2 }],
    portal: ['五边回廊', { sides: 5, twist: 3, innerRatio: 48, count: 18 }],
    aperture: ['八角光阑', { sides: 8, twist: 11, innerRatio: 60, count: 32, weight: 2 }],
  },
  draw(p, i) {
    const r = 240 * (1 - ((1 - p.innerRatio / 100) * i) / (p.count - 1))
    return [polygon(origin, r, p.sides, p.twist * i, p.weight)]
  },
})

export const rays = definePattern({
  id: 'rays',
  name: '射线',
  count: 96,
  parameters: {
    innerRatio: { min: 0, max: 90, default: 24 },
    sweep: { min: 1, max: 360, default: 360 },
    lobes: { min: 1, max: 24, default: 8, integer: true },
    modulation: { min: 0, max: 90, default: 36 },
    weight: lineWeight(3),
  },
  presets: {
    sun: ['日芒', { count: 40, innerRatio: 42, modulation: 0, weight: 7 }],
    sunfan: [
      '半圆光束',
      { count: 51, sweep: 180, angle: -90, innerRatio: 0, modulation: 0, y: 120 },
    ],
    pulse: ['双峰脉冲', { count: 128, lobes: 2, modulation: 64, angle: 90 }],
    burst: ['针状星爆', { count: 48, innerRatio: 8, lobes: 24, modulation: 60, weight: 5 }],
  },
  draw(p, i) {
    // A partial fan includes both endpoints, a full turn shares its seam.
    const t = p.sweep === 360 ? i / p.count : i / (p.count - 1)
    const degrees = t * p.sweep
    const inner = (240 * p.innerRatio) / 100
    const wave = (1 - Math.cos(2 * Math.PI * p.lobes * t)) / 2
    const outer = 240 - ((240 - inner) * p.modulation * wave) / 100
    const a = polar(origin, inner, degrees)
    const b = polar(origin, outer, degrees)
    return [{ kind: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, weight: p.weight }]
  },
})

export const starRing = definePattern({
  id: 'star-ring',
  name: '星环',
  count: 12,
  maxCount: 96,
  parameters: {
    tips: { min: 3, max: 12, default: 5, integer: true },
    starScale: { min: 1, max: 48, default: 17 },
    valley: { min: 8, max: 85, default: 40 },
    spin: { min: -180, max: 180, default: 0 },
  },
  presets: {
    sparkle: ['四芒闪光', { count: 8, tips: 4, starScale: 24, valley: 22 }],
    halo: ['细星光晕', { count: 32, tips: 6, starScale: 7, valley: 48 }],
    wheel: ['三芒风轮', { count: 6, tips: 3, starScale: 34, valley: 30, spin: 30 }],
    seal: ['锯齿印章', { count: 5, tips: 12, starScale: 35, valley: 72 }],
  },
  draw(p, i) {
    const angle = (360 * i) / p.count
    const r = (240 * p.starScale) / 100
    const center = polar(origin, 240 - r, angle)
    const vertices = Array.from({ length: 2 * p.tips }, (_, j) =>
      polar(center, j % 2 ? (r * p.valley) / 100 : r, angle + p.spin + (j * 180) / p.tips),
    )
    // Straight cubic spans keep each filled star a single editable path.
    const segments = vertices.map((c1, j) => {
      const end = vertices[(j + 1) % vertices.length]!
      return { c1, c2: end, end }
    })
    return [{ kind: 'bezier', start: vertices[0]!, segments }]
  },
})
