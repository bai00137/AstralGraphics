import { expect, it } from 'vitest'
import { generate } from '../packages/core/src'
import { dotMatrix, hudLines } from '../packages/generators/src/rows'

it('点阵按行渐变、列间距相等，省略零半径行', () => {
  const { shapes } = generate(dotMatrix, { count: 4, gradient: 100 })
  expect(shapes).toHaveLength(12)
  expect(shapes[0]).toMatchObject({ kind: 'dot', cx: -223, r: expect.closeTo(50 / 3) })
  expect(shapes[1]).toMatchObject({ cx: expect.closeTo(-223 / 3) })
  expect(shapes[4]).toMatchObject({ r: expect.closeTo(100 / 3) })
  expect(shapes.at(-1)).toMatchObject({ cx: 223, cy: 223, r: 50 })
})

it('HUD 折角等宽等高，末端留 6 单位间隙并追加 12 单位短线', () => {
  const { shapes } = generate(hudLines, { count: 2, bend: 34, weight: 3 }, 17)
  expect(shapes).toHaveLength(4)
  const [main, tail] = shapes
  if (main?.kind !== 'polyline' || tail?.kind !== 'polyline') throw new Error('Expected polylines')
  expect(main.weight).toBe(3)
  const elbow = main.points[1]!.x
  const end = main.points[3]!.x
  expect(elbow).toBeGreaterThanOrEqual(-114)
  expect(elbow).toBeLessThan(-34)
  expect(end + elbow).toBeCloseTo(106)
  expect(main.points).toEqual([
    { x: -240, y: -170 },
    { x: elbow, y: -170 },
    { x: elbow + 34, y: -204 },
    { x: end, y: -204 },
  ])
  expect(tail.points).toEqual([
    { x: end + 6, y: -204 },
    { x: end + 18, y: -204 },
  ])
})

it('HUD 折角高度为零时直接连接两端，种子影响线长', () => {
  const params = { count: 2, bend: 0 }
  const { shapes } = generate(hudLines, params, 1)
  expect(shapes[2]).toMatchObject({ points: [{ x: -240, y: 170 }, { y: 170 }] })
  expect(generate(hudLines, params, 2).shapes).not.toEqual(shapes)
})
