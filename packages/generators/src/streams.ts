import { definePattern, lineWeight } from './pattern'

export const streams = definePattern({
  id: 'streams',
  name: '流光',
  count: 24,
  maxCount: 64,
  parameters: {
    amplitude: { min: 0, max: 140, default: 88 },
    spread: { min: 0, max: 240, default: 136 },
    cycles: { min: 0.1, max: 4, default: 1.2 },
    phase: { min: -180, max: 180, default: 0 },
    weight: lineWeight(3),
  },
  presets: {
    silk: ['浮光绸带', { count: 30, spread: 180, angle: -24 }],
    aurora: ['极昼光幕', { count: 44, cycles: 0.6, phase: 85, spread: 222, weight: 2 }],
    filament: ['脉冲光纤', { count: 12, cycles: 3.2, amplitude: 62, spread: 64, weight: 4 }],
    vortex: [
      '双星涡流',
      { count: 20, cycles: 1.8, amplitude: 132, spread: 220, phase: -90, angle: 58 },
    ],
  },
  draw(p, i, random) {
    const lane = (i + (random() - 0.5) * 0.24) / (p.count - 1) - 0.5
    // A single envelope focuses the ribbon at both ends. Differential phase
    // folds it over itself while retaining a continuous path for each light.
    const points = Array.from({ length: 161 }, (_, j) => {
      const t = j / 160
      const envelope = Math.sin(Math.PI * t)
      const theta = Math.PI * (2 * p.cycles * (t - 0.5) + p.phase / 180)
      const bend = p.amplitude * Math.sin(theta + lane * envelope * 1.6)
      const fan = p.spread * lane * Math.sin(theta * 0.8 + 0.6)
      return { x: 480 * (t - 0.5), y: envelope * (bend + fan) }
    })
    return [{ kind: 'polyline', weight: p.weight, points }]
  },
})
