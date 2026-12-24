import { definePattern, lineWeight } from './pattern'

export const concentricCircles = definePattern({
  id: 'concentric-circles',
  name: '同心圆',
  count: 18,
  parameters: { weight: lineWeight(), innerRatio: { min: 0, max: 90, default: 10 } },
  presets: {
    dense: ['密集圆环', { count: 48, innerRatio: 30 }],
    target: ['靶心圆环', { count: 5, innerRatio: 0, weight: 12 }],
    rim: ['三重外环', { count: 3, innerRatio: 82, weight: 6 }],
    ripple: ['错位涟漪', { count: 16, innerRatio: 18, jitter: 38, weight: 3 }],
  },
  draw(p, i) {
    const inner = p.innerRatio / 100
    // At zero inner radius, use the center as a spacing origin, not a degenerate circle.
    const t = inner === 0 ? (i + 1) / p.count : i / (p.count - 1)
    const r = 240 * (inner + t * (1 - inner))
    return [{ kind: 'circle', cx: 0, cy: 0, r, weight: p.weight }]
  },
})

export const circularScale = definePattern({
  id: 'circular-scale',
  name: '刻度圆',
  count: 120,
  parameters: {
    weight: lineWeight(2),
    majorEvery: { min: 2, max: 24, default: 10, integer: true },
  },
  presets: {
    clock: ['时钟刻度', { count: 60, majorEvery: 5 }],
    compass: ['方位刻度', { count: 16, majorEvery: 4, weight: 10 }],
    alternating: ['长短交替', { count: 48, majorEvery: 2, angle: 4, weight: 6 }],
    spiral: ['螺旋刻度', { count: 80, majorEvery: 8, growth: -0.65, weight: 4 }],
  },
  draw(p, i) {
    const angle = (2 * Math.PI * i) / p.count
    const x = Math.sin(angle)
    const y = -Math.cos(angle)
    const major = i % p.majorEvery === 0
    const inner = major ? 185 : 217
    return [
      {
        kind: 'line',
        x1: x * 240,
        y1: y * 240,
        x2: x * inner,
        y2: y * inner,
        weight: major ? 2 * p.weight : p.weight,
      },
    ]
  },
})
