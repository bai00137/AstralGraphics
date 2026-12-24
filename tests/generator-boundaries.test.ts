import { expect, it } from 'vitest'
import type { NumberParameter } from '../packages/core/src'
import {
  createParameterFile,
  parseParameters,
  serializeParameters,
} from '../packages/exporters/src'
import {
  catalog,
  circularScale,
  concentricCircles,
  dotMatrix,
  hudLines,
  radialArray,
} from '../packages/generators/src'
import { renderSvg } from '../packages/renderer/src'

for (const [id, plugin] of catalog) {
  const fields = Object.entries<NumberParameter>(plugin.parameters)
  it(id + ' 逐项保留端点和合法小数，回读后可绘制', () => {
    for (const [key, { min, max, integer }] of fields) {
      const values = [min, max]
      if (!integer) values.push(min + 0.125)
      for (const value of values) {
        const file = createParameterFile(id, { [key]: value })
        const restored = parseParameters(serializeParameters(file))
        expect(restored.parameters[key], key).toBe(value)
        const geometry = plugin.run(restored.parameters, restored.seed)
        expect(renderSvg(geometry), key).not.toMatch(/NaN|Infinity|undefined/)
      }
    }
  })

  it(id + ' 生成与导入均拒绝微小越界、错误类型和非整数计数', () => {
    const file = createParameterFile(id)
    for (const [key, { min, max, integer }] of fields) {
      const invalid = [min - 1e-7, max + 1e-7, String(min), null, true, undefined]
      if (integer) invalid.push(min + 0.5)
      for (const value of invalid) {
        const label = key + '=' + String(value)
        const parameters = { ...file.parameters, [key]: value }
        expect(() => plugin.run(parameters), label).toThrow(RangeError)
        // An undefined field disappears in JSON. Import must not silently restore its default.
        const text = JSON.stringify({ ...file, parameters })
        expect(() => parseParameters(text), label).toThrow(TypeError)
      }
      for (const value of [NaN, Infinity, -Infinity])
        expect(() => plugin.run({ [key]: value }), key).toThrow(RangeError)
    }
  })

  it(id + ' 接受种子两端，拒绝越界和 JSON 指数溢出', () => {
    for (const seed of [0, 0xffffffff]) {
      const file = createParameterFile(
        id,
        { jitter: 100, count: plugin.parameters.count.min },
        seed,
      )
      const read = parseParameters(serializeParameters(file))
      expect(read.seed).toBe(seed)
      expect(plugin.run(read.parameters, read.seed)).toEqual(plugin.run(file.parameters, seed))
    }
    for (const seed of [-1, 0.5, 2 ** 32, Infinity, -Infinity, NaN]) {
      expect(() => plugin.run({}, seed)).toThrow(RangeError)
      expect(() => createParameterFile(id, {}, seed)).toThrow(RangeError)
    }
    // Numeric literals can overflow while parsing otherwise valid JSON.
    const text = JSON.stringify(createParameterFile(id, { radius: 240 }, 0))
    expect(() => parseParameters(text.replace('"seed":0', '"seed":1e400'))).toThrow(RangeError)
    expect(() => parseParameters(text.replace('"radius":240', '"radius":1e400'))).toThrow(TypeError)
  })
}

it('同心圆负增长到达 3% 后，最细描边和外圆仍为正', () => {
  const { shapes } = concentricCircles.run({
    count: 160,
    radius: 20,
    innerRatio: 90,
    weight: 0.2,
    growth: -1,
  })
  expect(shapes[0]).toMatchObject({ r: 18 })
  expect(shapes[96]).toMatchObject({ weight: expect.closeTo((0.2 / 12) * 0.04, 10) })
  for (const i of [97, 98, 159]) {
    expect(shapes[i]).toMatchObject({ weight: expect.closeTo(0.0005, 10) })
  }
  expect(shapes.at(-1)).toMatchObject({ r: expect.closeTo(0.6, 10) })
})

it('刻度圆主刻度间隔大于数量时只加粗首项，正负半圈相同', () => {
  for (const angle of [-180, 180]) {
    const { shapes } = circularScale.run({
      count: 2,
      majorEvery: 24,
      weight: 12,
      angle,
      x: -320,
      y: 320,
    })
    expect(shapes).toMatchObject([
      { x1: expect.closeTo(-320), y1: 560, y2: 505, weight: 24 },
      { x1: expect.closeTo(-320), y1: 80, y2: 103, weight: 12 },
    ])
  }
})

it('最大点阵仅在渐变达到 100% 时移除首行，其余行保持相对位置', () => {
  const input = { count: 46, jitter: 100, growth: 1 }
  const near = dotMatrix.run({ ...input, gradient: 99.999 }, 0xffffffff)
  const full = dotMatrix.run({ ...input, gradient: 100 }, 0xffffffff)
  expect(near.shapes).toHaveLength(46 * 46)
  expect(full.shapes).toHaveLength(45 * 46)
  const centers = (shapes: typeof full.shapes) =>
    shapes.map((s) => {
      if (s.kind !== 'dot' || s.r <= 0) throw new Error('点阵包含无效圆点')
      return [s.cx, s.cy]
    })
  expect(centers(full.shapes)).toEqual(centers(near.shapes).slice(46))
})

it('环形排列零步长时逐片增长，透明度为零仍保留闭合路径', () => {
  const { shapes, opacity } = radialArray.run({ count: 160, step: 0, growth: 1, opacity: 0 })
  expect(opacity).toBe(0)
  expect(shapes).toHaveLength(160)
  const last = shapes.at(-1)
  if (last?.kind !== 'bezier') throw new Error('缺少叶片')
  expect(last.start).toMatchObject({ x: 0, y: expect.closeTo(-65 * 2.59) })
  expect(last.segments.at(-1)?.end).toEqual(last.start)
})

it('HUD 最大折角缩至最小半径后，折线和尾线共享缩放与随机偏移', () => {
  const { shapes } = hudLines.run({ count: 2, bend: 100, radius: 20, jitter: 100 }, 0)
  const [main, tail] = shapes
  if (main?.kind !== 'polyline' || tail?.kind !== 'polyline') throw new Error('缺少折线')
  expect(main.points[2]!.x - main.points[1]!.x).toBeCloseTo(100 / 12)
  expect(main.points[2]!.y - main.points[1]!.y).toBeCloseTo(-100 / 12)
  expect(tail.points[0]!.x - main.points[3]!.x).toBeCloseTo(0.5)
  expect(tail.points[0]!.y).toBe(main.points[3]!.y)
  expect(tail.points[1]!.x - tail.points[0]!.x).toBeCloseTo(1)
})
