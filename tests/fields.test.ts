import { expect, it } from 'vitest'
import { halftone, repeatLines, squareGrid, waves } from '../packages/generators/src/fields'
import { renderSvg } from '../packages/renderer/src'

it('半调按面积表现亮度，零对比度时各点等大，极暗与极亮端仍保留可编辑的圆点', () => {
  function radii(contrast: number) {
    return halftone.run({ count: 5, toneField: 0, frequency: 2.5, contrast }).shapes.map((dot) => {
      if (dot.kind !== 'dot') throw new Error('缺少半调圆点')
      return dot.r
    })
  }
  const flat = radii(0)
  const rings = radii(100)
  expect(flat).toHaveLength(25)
  expect(new Set(flat).size).toBe(1)
  expect(Math.min(...rings)).toBeGreaterThan(0)
  expect(rings[11]).toBeCloseTo(rings[13]!)
  expect(rings[11]!).toBeLessThan(rings[12]!)
  expect(rings[12]! ** 2).toBeCloseTo(2 * flat[12]! ** 2)
})

it('波浪在四分之一周期达到给定振幅，180 度相位差使相邻行反向', () => {
  const traces = waves.run({ count: 3, cycles: 1, phaseStep: 180, amplitude: 92 }).shapes
  const samples = traces.map((wave) => {
    if (wave.kind !== 'polyline') throw new Error('缺少波线')
    expect(wave.points[0]!.x).toBe(-240)
    expect(wave.points.at(-1)!.x).toBe(240)
    return wave.points.find((p) => p.x === 120)!.y
  })
  expect(samples).toEqual([-242, 92, 58])
  for (const wave of waves.run({ amplitude: 0 }).shapes) {
    if (wave.kind !== 'polyline') throw new Error('缺少波线')
    expect(new Set(wave.points.map((p) => p.y)).size).toBe(1)
  }
})

it('重复线围绕各自中点旋转，跨度和长度互相独立', () => {
  const lines = repeatLines.run({ count: 3, lineSpan: 100, lineLength: 220, skew: 90 }).shapes
  for (const [i, line] of lines.entries()) {
    if (line.kind !== 'line') throw new Error('缺少直线')
    expect(Math.hypot(line.x2 - line.x1, line.y2 - line.y1)).toBeCloseTo(220)
    expect((line.x1 + line.x2) / 2).toBe(0)
    expect((line.y1 + line.y2) / 2).toBeCloseTo(50 * (i - 1))
    expect(line.y2 - line.y1).toBeCloseTo(220 * (i - 1))
  }
})

it('零间隙方格精确共享四角，增加间隙时格心保持不变', () => {
  const cells = (gridGap: number) =>
    squareGrid.run({ count: 2, gridGap }).shapes.map((cell) => {
      if (cell.kind !== 'polyline') throw new Error('缺少方格')
      expect(cell.points[4]).toEqual(cell.points[0])
      return cell.points
    })
  const tight = cells(0)
  expect(tight).toHaveLength(4)
  for (const [i, corner] of [2, 3, 1, 0].entries()) {
    expect(tight[i]![corner]).toEqual({ x: 0, y: 0 })
  }
  const loose = cells(50)
  expect(loose[0]![0]).toEqual({ x: -180, y: -180 })
  expect(loose[0]![2]).toEqual({ x: -60, y: -60 })
})

for (const [plugin, tag] of [
  [halftone, 'circle'],
  [waves, 'polyline'],
  [repeatLines, 'line'],
  [squareGrid, 'polygon'],
] as const) {
  it(plugin.name + ' 的组合极值和四套预设保留有效的原生 SVG 图元', () => {
    const extremum = (edge: 'min' | 'max') =>
      Object.fromEntries(Object.entries(plugin.parameters).map(([key, rule]) => [key, rule[edge]]))
    const presets = Object.values(plugin.presets)
    expect(presets).toHaveLength(4)
    for (const input of [extremum('min'), extremum('max'), ...presets]) {
      const geometry = plugin.run(input, 1024)
      expect(geometry.shapes.length).toBeGreaterThan(0)
      expect(geometry.shapes.length).toBeLessThanOrEqual(2100)
      const svg = renderSvg(geometry)
      expect(svg.split('<' + tag + ' ').length - 1).toEqual(geometry.shapes.length)
      expect(svg).not.toMatch(/NaN|Infinity|<image/)
    }
    const variation = { jitter: 10, count: 4 }
    const first = plugin.run(variation, 0)
    expect(plugin.run(variation, 0xffffffff)).not.toEqual(first)
    expect(plugin.run(variation, 0)).toEqual(first)
  })
}
