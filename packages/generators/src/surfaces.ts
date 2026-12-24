import type { Point, Shape } from '@astral/core'
import { definePattern, lineWeight } from './pattern'

const rad = Math.PI / 180
const tau = 2 * Math.PI

export const contours = definePattern({
  id: 'contours',
  name: '等高线',
  count: 24,
  maxCount: 64,
  parameters: {
    weight: lineWeight(2),
    lobes: { min: 2, max: 12, default: 4, integer: true },
    relief: { min: 0, max: 100, default: 82 },
    twist: { min: -180, max: 180, default: 110 },
  },
  presets: {
    basin: ['双峰盆地', { count: 20, lobes: 2, twist: -70, angle: 28 }],
    ridge: ['风蚀山脊', { count: 34, lobes: 5, twist: 175, relief: 100, weight: 1.5 }],
    lake: ['火山湖', { count: 12, lobes: 3, twist: 0, weight: 4 }],
    bloom: ['冰川褶皱', { count: 27, lobes: 10, relief: 56, twist: -145 }],
  },
  draw({ count, weight, lobes, relief, twist }, i) {
    const level = (i + 1) / count
    const phase = twist * rad * level
    // A monotone radial field: the changing harmonic's radial derivative
    // is bounded by .14 * hypot(1, PI), keeping adjacent levels separate.
    const points = Array.from({ length: 192 }, (_, j) => {
      const t = (tau * j) / 192
      const ridge =
        0.14 * Math.sin(lobes * t + phase) +
        0.075 * Math.cos((lobes + 1) * t + 0.7) +
        0.035 * Math.sin(2 * lobes * t) +
        0.09 * Math.cos(t - 0.8)
      const r = 240 * level * (1 + (relief / 100) * (ridge - 0.18))
      return { x: r * Math.cos(t), y: r * Math.sin(t) }
    })
    points.push(points[0]!)
    return [{ kind: 'polyline', points, weight }]
  },
})

export const globe = definePattern({
  id: 'globe',
  name: '经纬球',
  count: 24,
  minCount: 4,
  maxCount: 64,
  parameters: {
    weight: lineWeight(2),
    latitudes: { min: 1, max: 48, default: 13, integer: true },
    tilt: { min: -90, max: 90, default: 24 },
    longitude: { min: -180, max: 180, default: 7 },
  },
  presets: {
    polar: ['北极投影', { tilt: 90, count: 16, latitudes: 19 }],
    orbit: ['倾斜轨道', { tilt: 35, angle: 32, count: 32, latitudes: 9 }],
    equator: ['赤道正视', { tilt: 0, count: 16, latitudes: 7, weight: 3, longitude: 11 }],
    dusk: ['南半球', { tilt: -56, count: 10, latitudes: 28, angle: -28 }],
  },
  draw({ count, weight, latitudes, tilt, longitude }, i) {
    const shapes: Shape[] = []
    const sin = Math.sin(tilt * rad),
      cos = Math.cos(tilt * rad)
    function project(a: number, b: number): Point {
      return {
        x: 240 * Math.sin(a) * Math.cos(b),
        y: 240 * (Math.cos(a) * Math.cos(b) * sin - Math.sin(b) * cos),
      }
    }
    function arc(start: number, end: number, at: (t: number) => Point, closed = false) {
      if (end - start < 1e-7) return
      const steps = Math.ceil((end - start) * 24)
      const points = Array.from({ length: steps + 1 }, (_, j) =>
        at(start + ((end - start) * j) / steps),
      )
      if (closed) points[steps] = points[0]!
      shapes.push({ kind: 'polyline', weight, points })
    }
    const pole = Math.PI / 2
    // Clip analytically to z = cos(a) cos(b) cos(tilt) + sin(b) sin(tilt) >= 0.
    if (i === 0) {
      shapes.push({ kind: 'circle', r: 240, cx: 0, cy: 0, weight })
      for (let j = 1; j <= latitudes; j++) {
        const b = (Math.PI * j) / (latitudes + 1) - pole
        const depth = Math.sin(b) * sin
        const span = Math.cos(b) * cos
        if (depth + span < 1e-10) continue
        const extent = depth >= span ? Math.PI : Math.acos(-depth / span)
        arc(-extent, extent, (a) => project(a, b), extent === Math.PI)
      }
    }
    const a = longitude * rad + (i * tau) / count
    const depth = Math.cos(a) * cos
    if (tilt === 0) {
      if (depth > 1e-10) arc(-pole, pole, (b) => project(a, b))
    } else if (tilt > 0) arc(Math.atan2(-depth, sin), pole, (b) => project(a, b))
    else arc(-pole, Math.atan2(depth, -sin), (b) => project(a, b))
    return shapes
  },
})

export const terrain = definePattern({
  id: 'terrain',
  name: '棱柱地形',
  count: 12,
  maxCount: 24,
  parameters: {
    weight: lineWeight(1.6),
    elevation: { min: 0, max: 220, default: 116 },
    pitch: { min: 10, max: 80, default: 40 },
    spacing: { min: 0, max: 85, default: 26 },
    frequency: { min: 0.5, max: 6, default: 2.5 },
  },
  presets: {
    plateau: ['晶体高原', { count: 8, elevation: 144, frequency: 1, spacing: 16, weight: 2.5 }],
    pulse: ['涟漪方阵', { count: 18, elevation: 68, frequency: 4, spacing: 32, pitch: 52 }],
    towers: ['悬浮塔群', { count: 6, elevation: 210, spacing: 53, pitch: 24, weight: 3 }],
    tiles: ['等距瓦片', { count: 14, elevation: 32, pitch: 68, spacing: 10, frequency: 3 }],
  },
  draw({ count, weight, elevation, pitch, spacing, frequency }, i) {
    const shapes: Shape[] = []
    const step = 240 / count
    const dx = step * (1 - spacing / 100),
      dy = dx * Math.sin(pitch * rad)
    for (let j = 0; j < count; j++) {
      const u = (2 * i + 1) / count - 1,
        v = (2 * j + 1) / count - 1
      const r = Math.hypot(u, v)
      const field = (0.55 + 0.45 * Math.cos(r * frequency * Math.PI)) * Math.exp(-r * r)
      const height = (12 + field * elevation) * Math.cos(pitch * rad)
      const x = step * (i - j),
        y =
          step * (i + j - count + 1) * Math.sin(pitch * rad) +
          (0.35 * elevation + 6) * Math.cos(pitch * rad)
      const top = y - height
      const left = { x: x - dx, y: top },
        right = { x: x + dx, y: top }
      shapes.push(
        {
          kind: 'polyline',
          weight,
          points: [
            left,
            { x, y: top - dy },
            right,
            { x: x + dx, y },
            { x, y: y + dy },
            { x: x - dx, y },
            left,
          ],
        },
        { kind: 'polyline', weight, points: [left, { x, y: top + dy }, right] },
        { kind: 'line', weight, x1: x, y1: top + dy, x2: x, y2: y + dy },
      )
    }
    return shapes
  },
})
