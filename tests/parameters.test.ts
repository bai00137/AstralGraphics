import { expect, it } from 'vitest'
import {
  createParameterFile,
  MAX_PARAMETER_BYTES,
  parseParameters,
  serializeParameters,
  validateParameterFile,
} from '../packages/exporters/src/parameters'
import { catalog } from '../packages/generators/src'

for (const [id, plugin] of catalog) {
  it(id + ' 补齐默认参数并在 JSON 回读后重现相同几何', () => {
    const params = { count: 6, angle: -31.5, jitter: 8, opacity: 45 }
    const frame = { width: 701, height: 429, color: '#9f002f', scale: 0.72 }
    const file = createParameterFile(id, params, 0xffffffff, frame)
    const text = serializeParameters(file)
    const restored = parseParameters(text)
    expect(Object.keys(restored.parameters)).toEqual(Object.keys(plugin.parameters))
    expect(restored).toEqual(file)
    expect(restored.frame).toEqual(frame)
    expect(serializeParameters(restored)).toBe(text)
    expect(catalog.get(restored.generatorId)!.run(restored.parameters, restored.seed)).toEqual(
      plugin.run(params, 0xffffffff),
    )
  })
}

it('只在创建时填充缺省值，保存与载入使用同样的严格校验', () => {
  const file = createParameterFile('dot-matrix')
  expect(file.seed).toBe(0)
  expect(file.frame).toEqual({ width: 640, height: 640, scale: 1, color: '#3a5bc2' })
  for (const change of [
    { format: 'other' },
    { version: 2 },
    { generatorVersion: '0' },
    { generatorId: 'unknown' },
    { layers: [] },
    { seed: undefined },
    { seed: -1 },
    { seed: 0.1 },
    { seed: 2 ** 32 },
    { seed: '1' },
    { parameters: {} },
    { parameters: null },
    { parameters: [] },
    { parameters: { ...file.parameters, count: 47 } },
    { parameters: { ...file.parameters, unknown: 0 } },
    { frame: { width: 320 } },
    { frame: { ...file.frame, opacity: 0 } },
    { frame: { ...file.frame, height: 8193 } },
    { frame: { ...file.frame, scale: 0 } },
    { frame: { ...file.frame, scale: 1e300 } },
    { frame: { ...file.frame, scale: 1e-300 } },
    { frame: { ...file.frame, color: 'red' } },
  ]) {
    const invalid = { ...file, ...change }
    expect(() => validateParameterFile(invalid)).toThrow()
    expect(() => serializeParameters(invalid as typeof file)).toThrow()
    expect(() => parseParameters(JSON.stringify(invalid))).toThrow()
  }
})

it('按 UTF-8 字节限制 JSON 大小并拒绝无效文本', () => {
  const file = createParameterFile('hud-lines')
  const limit = serializeParameters(file).padEnd(MAX_PARAMETER_BYTES)
  expect(parseParameters(limit)).toEqual(file)
  expect(() => parseParameters(limit + ' ')).toThrow(/64 KiB/)
  expect(() => parseParameters(limit.slice(0, -1) + '线')).toThrow(/64 KiB/)
  expect(() => parseParameters('{')).toThrow(SyntaxError)
  expect(() => parseParameters('null')).toThrow(TypeError)
})
