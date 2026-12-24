import { definePattern, lineWeight } from './pattern'

export const dotMatrix = definePattern({
  id: 'dot-matrix',
  name: '点阵',
  count: 27,
  maxCount: 46,
  parameters: { gradient: { min: 0, max: 100, default: 85 } },
  presets: {
    uniform: ['均匀点阵', { gradient: 0 }],
    diamond: ['菱形网点', { count: 11, gradient: 0, angle: 45, radius: 190 }],
    fade: ['横向渐隐', { count: 16, gradient: 100, angle: 90 }],
    weave: ['错行网点', { count: 14, gradient: 35, jitter: 16, growth: -0.9 }],
  },
  draw({ count, gradient }, i) {
    const row = i / (count - 1)
    const r = (200 / count) * (1 - ((1 - row) * gradient) / 100)
    if (r === 0) return []
    return Array.from({ length: count }, (_, column) => ({
      kind: 'dot' as const,
      cx: (column / (count - 1) - 0.5) * 446,
      cy: (row - 0.5) * 446,
      r,
    }))
  },
})

export const hudLines = definePattern({
  id: 'hud-lines',
  name: 'HUD 线',
  count: 12,
  maxCount: 160,
  parameters: { weight: lineWeight(), bend: { min: 0, max: 100, default: 34 } },
  presets: {
    flat: ['平直序列', { bend: 0 }],
    traces: ['粗线折角', { count: 6, bend: 74, weight: 8, y: 37 }],
    vertical: ['纵向排线', { count: 15, bend: 30, weight: 4, angle: 90, x: -15 }],
    bus: ['密集走线', { count: 38, bend: 18, weight: 3, y: 9 }],
  },
  draw({ count, bend, weight }, i, random) {
    const y = (i / (count - 1)) * 340 - 170
    const offset = random() * 80
    const elbow = -114 + offset
    const end = 220 - offset
    const points = [{ x: -240, y }]
    if (bend > 0) points.push({ x: elbow, y }, { x: elbow + bend, y: y - bend })
    points.push({ x: end, y: y - bend })
    return [
      { kind: 'polyline', weight, points },
      {
        kind: 'polyline',
        weight,
        points: [
          { x: end + 6, y: y - bend },
          { x: end + 18, y: y - bend },
        ],
      },
    ]
  },
})
