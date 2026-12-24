import { expect, it } from 'vitest'
import { streams } from '../packages/generators/src/streams'
import { renderSvg } from '../packages/renderer/src'

it('流光在两个边界上均输出完整且有限的矢量轨迹', () => {
  for (const bound of ['min', 'max'] as const) {
    const input = Object.fromEntries(
      Object.entries(streams.parameters).map(([key, spec]) => [key, spec[bound]]),
    )
    const geometry = streams.run(input, 1024)
    expect(geometry.shapes).toHaveLength(input.count!)
    const svg = renderSvg(geometry)
    expect(svg.match(/<polyline/g)).toHaveLength(input.count!)
    expect(svg).not.toMatch(/NaN|Infinity|<image/)
  }
})

it('流光在端点收束，种子决定每条光轨的细微偏转', () => {
  const geometry = streams.run({}, 42)
  expect(streams.run({}, 42)).toEqual(geometry)
  expect(streams.run({}, 43)).not.toEqual(geometry)
  for (const shape of geometry.shapes) {
    if (shape.kind !== 'polyline') throw new Error('预期折线')
    expect(shape.points[0]!.x).toBe(-240)
    expect(shape.points.at(-1)!.x).toBe(240)
    expect(shape.points[0]!.y).toBeCloseTo(0)
    expect(shape.points.at(-1)!.y).toBeCloseTo(0)
  }
})
