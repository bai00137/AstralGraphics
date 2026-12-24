import { definePattern, lineWeight } from './pattern'

const tau = Math.PI * 2

// Sample a continuous tone field at cell centers. Dots encode ink area, not diameter.
function tone(field: number, u: number, v: number, frequency: number) {
  const k = tau * frequency
  switch (field) {
    case 0:
      return (1 + Math.cos(k * Math.hypot(u, v))) / 2
    case 1:
      return (1 + Math.cos(k * u) * Math.cos(k * v)) / 2
    case 2:
      return (1 + Math.sin(k * (u + v))) / 2
    default:
      return Math.pow(Math.max(0, 1 - 2 * Math.hypot(u, v)), frequency)
  }
}

export const halftone = definePattern({
  id: 'halftone',
  name: '半调',
  count: 33,
  maxCount: 45,
  parameters: {
    toneField: { min: 0, max: 3, default: 0, integer: true },
    frequency: { min: 0.1, max: 10, default: 3.5 },
    contrast: { min: 0, max: 100, default: 98 },
  },
  presets: {
    echo: ['同心波纹', { count: 45, frequency: 6, contrast: 100 }],
    plaid: ['交叉网屏', { count: 37, toneField: 1, frequency: 4, contrast: 100 }],
    diagonal: ['斜纹网点', { count: 25, toneField: 2, frequency: 3, contrast: 96 }],
    vignette: ['径向渐变', { count: 41, toneField: 3, frequency: 0.6, contrast: 100 }],
  },
  draw(p, row) {
    const v = (row + 0.5) / p.count - 0.5
    return Array.from({ length: p.count }, (_, col) => {
      const u = (col + 0.5) / p.count - 0.5
      const coverage = 0.5 + ((tone(p.toneField, u, v, p.frequency) - 0.5) * p.contrast) / 100
      return {
        kind: 'dot' as const,
        cx: 480 * u,
        cy: 480 * v,
        r: (228 / p.count) * Math.sqrt(Math.max(0.01, coverage)),
      }
    })
  },
})

export const waves = definePattern({
  id: 'waves',
  name: '波浪',
  count: 21,
  maxCount: 80,
  parameters: {
    amplitude: { min: 0, max: 140, default: 62 },
    cycles: { min: 0.1, max: 8, default: 1.5 },
    phaseStep: { min: -180, max: 180, default: 15 },
    weight: lineWeight(3),
  },
  presets: {
    swell: ['长波涌动', { count: 26, cycles: 1, amplitude: 92, phaseStep: 8 }],
    ribbon: ['平行波带', { count: 14, cycles: 3, amplitude: 36, phaseStep: 0, weight: 6 }],
    braid: ['交织波形', { count: 16, cycles: 2, amplitude: 48, phaseStep: 180 }],
    tide: ['逆向潮汐', { count: 32, cycles: 2.5, amplitude: 72, phaseStep: -13, weight: 2 }],
  },
  draw(p, i) {
    const offset = i - (p.count - 1) / 2
    const baseline = (300 * offset) / (p.count - 1)
    const phase = (offset * p.phaseStep * Math.PI) / 180
    const segments = Math.max(64, Math.ceil(p.cycles * 40))
    const points = Array.from({ length: segments + 1 }, (_, j) => {
      const t = j / segments - 0.5
      return { x: 480 * t, y: baseline + p.amplitude * Math.sin(tau * p.cycles * t + phase) }
    })
    return [{ kind: 'polyline', points, weight: p.weight }]
  },
})

export const repeatLines = definePattern({
  id: 'repeat-lines',
  name: '重复线',
  count: 32,
  parameters: {
    lineSpan: { min: 0, max: 480, default: 260 },
    lineLength: { min: 10, max: 480, default: 350 },
    skew: { min: -90, max: 90, default: 3 },
    weight: lineWeight(3),
  },
  presets: {
    parallels: [
      '平行排线',
      { count: 23, lineSpan: 360, lineLength: 360, skew: 0, weight: 6, angle: 45 },
    ],
    spindle: ['纺锤线束', { count: 40, lineSpan: 80, lineLength: 434, skew: 2 }],
    twist: ['扭转线带', { count: 54, lineSpan: 260, lineLength: 250, skew: -7 }],
    spoke: ['交叉线轴', { count: 20, lineSpan: 0, lineLength: 440, skew: 9, weight: 4 }],
  },
  draw(p, i) {
    const offset = i - (p.count - 1) / 2
    const y = (p.lineSpan * offset) / (p.count - 1)
    const a = (offset * p.skew * Math.PI) / 180
    const dx = (p.lineLength / 2) * Math.cos(a)
    const dy = (p.lineLength / 2) * Math.sin(a)
    return [{ kind: 'line', x1: -dx, y1: y - dy, x2: dx, y2: y + dy, weight: p.weight }]
  },
})

export const squareGrid = definePattern({
  id: 'square-grid',
  name: '方形网格',
  count: 12,
  maxCount: 45,
  parameters: {
    gridGap: { min: 0, max: 90, default: 18 },
    weight: lineWeight(3),
  },
  presets: {
    graph: ['方格纸', { count: 24, gridGap: 0, weight: 2 }],
    frames: ['粗框阵列', { count: 6, gridGap: 24, weight: 10 }],
    diamonds: ['菱格窗', { count: 10, gridGap: 14, angle: 45, radius: 186, weight: 4 }],
    taper: ['收束方阵', { count: 34, growth: -1, gridGap: 35, weight: 2, y: 38 }],
  },
  draw(p, row) {
    const pitch = 480 / p.count
    const inset = (pitch * p.gridGap) / 200
    const top = row * pitch - 240 + inset
    const bottom = (row + 1) * pitch - 240 - inset
    return Array.from({ length: p.count }, (_, col) => {
      const left = col * pitch - 240 + inset
      const right = (col + 1) * pitch - 240 - inset
      const start = { x: left, y: top }
      return {
        kind: 'polyline' as const,
        points: [
          start,
          { x: right, y: top },
          { x: right, y: bottom },
          { x: left, y: bottom },
          start,
        ],
        weight: p.weight,
      }
    })
  },
})
