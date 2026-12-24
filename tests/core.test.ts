import { describe, expect, it } from 'vitest'
import {
  generate,
  resolveParameters,
  seededRandom,
  type GeneratorPlugin,
} from '../packages/core/src'

const parameters = {
  count: { min: 1, max: 3, default: 2, integer: true },
  radius: { min: 0, max: 1, default: 0.5 },
}
const sample: GeneratorPlugin<typeof parameters, number[]> = {
  id: 'sample',
  name: '测试',
  version: '1',
  parameters,
  formats: ['json'],
  renderers: ['svg'],
  presets: { small: { radius: 0.25 } },
  animated: false,
  generate: ({ count, radius }, random) => Array.from({ length: count }, () => random() * radius),
}

describe('生成器协议', () => {
  it('补齐默认值，允许预设覆盖和闭区间边界', () => {
    expect(resolveParameters(parameters)).toEqual({ count: 2, radius: 0.5 })
    expect(resolveParameters(parameters, sample.presets.small)).toEqual({ count: 2, radius: 0.25 })
    expect(generate(sample, { count: 1, radius: 0 })).toEqual([0])
    expect(generate(sample, { count: 3, radius: 1 })).toHaveLength(3)
  })
  it('拒绝未知参数、错误类型、非有限值及越界输入', () => {
    for (const bad of [null, [], '1', { typo: 1 }, { toString: 0 }, { count: 1.5 }])
      expect(() => generate(sample, bad)).toThrow()
    for (const radius of [null, undefined, '0', NaN, Infinity, -1, 1.1])
      expect(() => generate(sample, { radius })).toThrow(RangeError)
  })
  it('覆盖参数也不能掩盖非法默认值或范围', () => {
    for (const rule of [{ default: 4 }, { min: 2, max: 1 }, { max: Infinity }])
      expect(() => resolveParameters({ n: { ...parameters.count, ...rule } }, { n: 1 })).toThrow()
  })
  it('每次生成从指定种子开始，默认种子为零', () => {
    const first = generate(sample)
    expect(generate(sample, {}, 0xffffffff)).not.toEqual(first)
    expect(generate(sample, { count: 2 }, 0)).toEqual(first)
    expect(first).toEqual([0.13321460434235632, 0.00016487285029143095])
  })
  it('拒绝非 uint32 种子', () => {
    for (const seed of [-1, 1.5, 2 ** 32, NaN, Infinity])
      expect(() => seededRandom(seed)).toThrow(RangeError)
  })
})
