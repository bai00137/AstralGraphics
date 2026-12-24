import { expect, it } from 'vitest'
import { ascii, barcode, extrusion, mockCode } from '../packages/generators/src/signals'
import { renderSvg } from '../packages/renderer/src'

it('条码按种子排布四档线宽，护栏延伸至额定高度', () => {
  const options = { count: 40, barFill: 80, barHeight: 200, guardEvery: 8 }
  const { shapes } = barcode.run(options, 1024)
  expect(shapes).toHaveLength(40)
  expect(barcode.run(options, 0).shapes).not.toEqual(shapes)
  expect(barcode.run(options, 1024).shapes).toEqual(shapes)
  const widths = new Set<number>()
  shapes.forEach((bar, i) => {
    if (bar.kind !== 'line') throw new Error('预期直线')
    const x = (i + 0.5) * 12 - 240
    expect(bar).toMatchObject({ x1: x, x2: x, y1: -100, y2: i % 8 === 0 || i === 39 ? 100 : 78 })
    expect(bar.weight).toBeLessThan(12)
    widths.add(bar.weight)
  })
  expect(widths.size).toBe(4)
})

it('模拟编码的三个角标独立于着墨率与种子，留有分隔带', () => {
  for (const codeDensity of [5, 95]) {
    const { shapes } = mockCode.run({ count: 28, codeGap: 25, codeDensity }, codeDensity)
    const cells = new Set(
      shapes.map((s) => {
        if (s.kind !== 'line') throw new Error('预期水平线')
        expect(s.weight).toBe(12)
        expect(s.x2 - s.x1).toBe(12)
        return [(s.x1 + 222) / 16, (s.y1 + 216) / 16].join(',')
      }),
    )
    for (const [dx, dy] of [
      [0, 0],
      [21, 0],
      [0, 21],
    ] as const) {
      for (let i = 0; i < 7; i++) {
        expect(cells.has([dx + i, dy].join(','))).toBe(true)
        expect(cells.has([dx + i, dy + 3].join(','))).toBe(i !== 1 && i !== 5)
      }
    }
    expect(cells.has('7,3')).toBe(false)
    expect(cells.has('3,7')).toBe(false)
  }
  expect(mockCode.run({}, 0)).not.toEqual(mockCode.run({}, 0xffffffff))
})

it('ASCII 不依赖字体，四种明暗场均输出矢量笔画和圆点', () => {
  const patterns = new Set<string>()
  for (const glyphField of [1, 2, 3, 4]) {
    const output = ascii.run({ count: 32, glyphField })
    expect(output.shapes.length).toBeGreaterThanOrEqual(32 * 32)
    expect(output.shapes.length).toBeLessThanOrEqual(2048)
    const svg = renderSvg(output)
    expect(svg).toContain('<line ')
    expect(svg).toContain('<circle ')
    expect(svg).not.toMatch(/font|<text|<image/)
    patterns.add(svg)
  }
  expect(patterns.size).toBe(4)
})

it('挤出轮廓闭合，增长、随机偏移与扭转后的棱边端点仍与下一截面重合', () => {
  for (const growth of [-1, 0, 1]) {
    const { shapes } = extrusion.run(
      { count: 80, facetCount: 20, twistAngle: -180, growth, jitter: 100, angle: 48 },
      1024,
    )
    expect(shapes.length).toBe(80 + 79 * 20)
    for (const i of [0, 39, 78]) {
      const start = shapes[21 * i],
        end = shapes[21 * (i + 1)]
      if (start?.kind !== 'polyline' || end?.kind !== 'polyline') throw new Error('缺少截面')
      expect(start.points.at(-1)).toEqual(start.points[0])
      for (let k = 0; k < 20; k++) {
        const edge = shapes[21 * i + 1 + k]
        const a = start.points[k]!,
          b = end.points[k]!
        expect(edge).toMatchObject({
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
        })
      }
    }
  }
})

for (const plugin of [barcode, mockCode, ascii, extrusion]) {
  it(plugin.id + ' 的最小与最大参数组合均可复现并导出原生矢量', () => {
    for (const edge of ['min', 'max'] as const) {
      const params = Object.fromEntries(
        Object.entries(plugin.parameters).map(([k, rule]) => [k, rule[edge]]),
      )
      const geometry = plugin.run(params, 0xffffffff)
      expect(geometry.shapes.length).toBeGreaterThan(0)
      expect(geometry.shapes.length).toBeLessThanOrEqual(2100)
      expect(geometry).toEqual(JSON.parse(JSON.stringify(geometry)))
      const svg = renderSvg(geometry)
      expect(svg).toEqual(renderSvg(plugin.run(params, 0xffffffff)))
      expect(svg).not.toMatch(/NaN|undefined|Infinity|<text|<image/)
    }
  })
}
