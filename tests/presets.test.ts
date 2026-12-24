import { expect, it } from 'vitest'
import { resolveParameters } from '../packages/core/src'
import { catalog } from '../packages/generators/src'

it('保留 0.1.0 的预设 ID、名称与原始数值参数', () => {
  const originals = [
    ['concentric-circles', 'dense', '密集圆环', { count: 48, innerRatio: 30 }],
    ['circular-scale', 'clock', '时钟刻度', { count: 60, majorEvery: 5 }],
    ['dot-matrix', 'uniform', '均匀点阵', { gradient: 0 }],
    ['radial-array', 'sparse', '疏朗叶片', { count: 12, step: 30 }],
    ['hud-lines', 'flat', '平直序列', { bend: 0 }],
  ] as const
  for (const [id, key, name, params] of originals) {
    const plugin = catalog.get(id)!
    expect(plugin.presetNames[key]).toBe(name)
    expect(plugin.presets[key]).toEqual(params)
  }
})

for (const [id, plugin] of catalog) {
  it(id + ' 的内置预设名称与参数一一对应，且生成不同的几何', () => {
    const keys = Object.keys(plugin.presets)
    expect(keys).toHaveLength(4)
    expect(Object.keys(plugin.presetNames)).toEqual(keys)
    const labels = Object.values(plugin.presetNames)
    expect(new Set(labels).size).toBe(keys.length)
    for (const label of labels) expect(label).toMatch(/\p{Script=Han}/u)

    const shapes = new Set([JSON.stringify(plugin.run({}, 1024).shapes)])
    for (const values of Object.values(plugin.presets)) {
      const result = plugin.run(values, 1024)
      expect(result.opacity).toBeGreaterThan(0)
      expect(result.shapes.length).toBeGreaterThan(0)
      shapes.add(JSON.stringify(result.shapes))
    }
    expect(shapes.size).toBe(keys.length + 1)
  })

  for (const [key, values] of Object.entries(plugin.presets)) {
    it(id + '/' + key + ' 参数合法，补齐默认值后按原种子复现', () => {
      const complete = resolveParameters(plugin.parameters, values)
      expect(complete).toMatchObject(values)
      const original = plugin.run(values, 1024)
      plugin.run(values, 0xffffffff)
      expect(plugin.run(complete, 1024)).toEqual(original)
    })
  }
}
