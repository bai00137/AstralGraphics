import { expect, it } from 'vitest'
import { contours, globe, terrain } from '../packages/generators/src/surfaces'
import { renderSvg } from '../packages/renderer/src'

it('等高线闭合，零起伏时各层是同心圆', () => {
  const { shapes } = contours.run({ count: 8, relief: 0 })
  expect(shapes).toHaveLength(8)
  for (const [i, shape] of shapes.entries()) {
    if (shape.kind !== 'polyline') throw new Error('预期等高线')
    expect(shape.points.at(-1)).toEqual(shape.points[0])
    expect(shape.points.every(({ x, y }) => Math.abs(Math.hypot(x, y) - 30 * (i + 1)) < 1e-8)).toBe(
      true,
    )
  }
})

it('经纬球正交投影隐藏背面，轮廓内保留正面经线和纬线', () => {
  const { shapes } = globe.run({ count: 12, latitudes: 5, longitude: 10, tilt: 0 })
  expect(shapes).toHaveLength(12)
  expect(shapes[0]).toMatchObject({ kind: 'circle', r: 240 })
  for (const tilt of [-90, -25, 0, 25, 90]) {
    for (const shape of globe.run({ tilt }).shapes.slice(1)) {
      if (shape.kind !== 'polyline') throw new Error('预期经纬线')
      expect(shape.points.every(({ x, y }) => Math.hypot(x, y) <= 240.000001)).toBe(true)
    }
  }
})

it('每根棱柱有闭合外轮廓，俯角改变投影', () => {
  const svg = renderSvg(terrain.run({ count: 6, pitch: 30 }))
  expect(svg.match(/<polygon /g)).toHaveLength(36)
  expect(svg).not.toEqual(renderSvg(terrain.run({ count: 6, pitch: 60 })))
})

for (const plugin of [terrain, globe, contours]) {
  it(plugin.name + ' 四套预设独立，种子可重现，输出原生矢量', () => {
    const previews = Object.values(plugin.presets).map((input) => renderSvg(plugin.run(input)))
    expect(new Set(previews).size).toBe(4)
    expect(previews.join('')).not.toMatch(/<image|NaN|Infinity/)
    expect(plugin.run({ jitter: 6 }, 11)).toEqual(plugin.run({ jitter: 6 }, 11))
    expect(plugin.run({ jitter: 6 }, 11)).not.toEqual(plugin.run({ jitter: 6 }, 12))
  })
}
