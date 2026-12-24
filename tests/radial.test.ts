import { describe, expect, it } from 'vitest'
import { generate } from '../packages/core/src'
import { radialArray } from '../packages/generators/src/radial'

describe('环形排列', () => {
  it('默认一圈 48 枚叶片，每片由两段闭合三次贝塞尔曲线组成', () => {
    const { shapes } = generate(radialArray)
    expect(shapes).toHaveLength(48)
    for (const shape of shapes) {
      if (shape.kind !== 'bezier') throw new Error('预期贝塞尔叶片')
      expect(shape.segments).toHaveLength(2)
      expect(shape.segments[1]?.end).toEqual(shape.start)
    }
    expect(shapes[12]).toMatchObject({
      start: { x: 65, y: expect.closeTo(0) },
      segments: [
        {
          c1: { x: 89, y: expect.closeTo(80) },
          c2: { x: 172, y: 141 },
          end: { x: 229, y: expect.closeTo(94) },
        },
        { c1: { x: 167, y: 174 }, c2: { x: expect.closeTo(75), y: expect.closeTo(94) } },
      ],
    })
  })

  it('角度步长独立于叶片数量，允许重叠和整圈回绕', () => {
    const { shapes } = generate(radialArray, { count: 3, step: 180 })
    expect(shapes[0]).toEqual(shapes[2])
    expect(shapes[1]).toMatchObject({ start: { x: expect.closeTo(0), y: 65 } })
    const { shapes: stacked } = generate(radialArray, { count: 2, step: 0 })
    expect(stacked[0]).toEqual(stacked[1])
  })
})
