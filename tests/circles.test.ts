import { describe, expect, it } from 'vitest'
import { generate } from '../packages/core/src'
import { circularScale, concentricCircles } from '../packages/generators/src/circles'

describe('同心圆', () => {
  it('按内径比等距排布并保留外圆', () => {
    const { shapes } = generate(concentricCircles, { count: 4, innerRatio: 25 })
    expect(shapes).toEqual(
      [60, 120, 180, 240].map((r) => ({ kind: 'circle', cx: 0, cy: 0, r, weight: 1.6 })),
    )
  })

  it('内径比为零时从圆心开始等分，保留指定数量的可见圆', () => {
    const { shapes } = generate(concentricCircles, { count: 3, innerRatio: 0 })
    expect(shapes).toMatchObject([{ r: 80 }, { r: 160 }, { r: 240 }])
  })
})

describe('刻度圆', () => {
  it('从正上方顺时针转动，主刻度更长且加粗，不重复终点', () => {
    const { shapes } = generate(circularScale, { count: 4, majorEvery: 2 })
    expect(shapes).toHaveLength(4)
    expect(shapes[0]).toMatchObject({ kind: 'line', y1: -240, y2: -185, weight: 4 })
    expect(shapes[1]).toMatchObject({ x1: 240, x2: 217, weight: 2 })
    expect(shapes[2]).toMatchObject({ y1: 240, y2: 185, weight: 4 })
    expect(shapes[3]).toMatchObject({ x1: -240, x2: -217, weight: 2 })
  })

  it('拒绝分数刻度间隔', () => {
    expect(() => generate(circularScale, { majorEvery: 2.5 })).toThrow(RangeError)
  })
})
