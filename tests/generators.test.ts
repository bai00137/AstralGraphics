import { expect, it } from 'vitest'
import { catalog } from '../packages/generators/src'

it('22 种插件按产品清单注册，首批默认输出保持兼容', () => {
  expect([...catalog.keys()]).toEqual([
    'concentric-circles',
    'circular-scale',
    'dot-matrix',
    'radial-array',
    'hud-lines',
    'halftone',
    'barcode',
    'waves',
    'repeat-lines',
    'polygon-grid',
    'basic-shapes',
    'nested-shapes',
    'square-grid',
    'rays',
    'star-ring',
    'mock-code',
    'ascii',
    'extrusion',
    'contours',
    'globe',
    'terrain',
    'streams',
  ])
  expect([...catalog.values()].slice(0, 5).map((p) => p.run().shapes.length)).toEqual([
    18, 120, 729, 48, 24,
  ])
})

for (const [id, plugin] of catalog) {
  it(id + ' 校验边界与预设，几何可无损序列化', () => {
    const check = (input: unknown) => {
      const geometry = plugin.run(input)
      expect(geometry.shapes.length).toBeGreaterThan(0)
      expect(JSON.parse(JSON.stringify(geometry))).toEqual(geometry)
    }
    for (const edge of ['min', 'max'] as const) {
      check(Object.fromEntries(Object.entries(plugin.parameters).map(([k, v]) => [k, v[edge]])))
    }
    for (const preset of Object.values(plugin.presets)) check(preset)
    for (const [key, rule] of Object.entries(plugin.parameters)) {
      for (const edge of [rule.min, rule.max]) check({ [key]: edge })
      for (const value of [rule.min - 1, rule.max + 1, NaN])
        expect(() => plugin.run({ [key]: value })).toThrow(RangeError)
    }
  })
  it(id + ' 种子复现且不受其他生成调用干扰', () => {
    const input = { jitter: 14, count: 5 }
    const original = plugin.run(input, 0)
    expect(plugin.run(input, 0xffffffff)).not.toEqual(original)
    expect(plugin.run(input, 0)).toEqual(original)
    const record = JSON.parse(JSON.stringify({ id, version: plugin.version, input, seed: 0 }))
    const restored = catalog.get(record.id)!
    expect(restored.version).toEqual(record.version)
    expect(restored.run(record.input, record.seed)).toEqual(original)
  })
}

it('先缩放再旋转和平移，缩放线宽，透明度统一为 0 到 1', () => {
  const p = catalog.get('circular-scale')!
  const result = p.run({ radius: 120, angle: 90, x: 10, y: 20, opacity: 25 })
  expect(result.opacity).toBe(0.25)
  expect(result.shapes[0]).toMatchObject({ x1: 130, y1: expect.closeTo(20), weight: 2 })
})
