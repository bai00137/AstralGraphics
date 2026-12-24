import { expect, it } from 'vitest'
import type { Point, Shape } from '../packages/core/src'
import {
  basicShapes,
  nestedShapes,
  polygonGrid,
  rays,
  starRing,
} from '../packages/generators/src/forms'
import { renderSvg } from '../packages/renderer/src'

function vertices(shape: Shape) {
  if (shape.kind !== 'polyline') throw new Error('缺少多边形')
  expect(shape.points[0]).toEqual(shape.points.at(-1))
  return shape.points.slice(0, -1)
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

it('蜂巢横向与斜向相邻的单元各共用一条边', () => {
  const { shapes } = polygonGrid.run({ count: 3, sides: 6, stagger: 50, cellScale: 100 })
  expect(shapes).toHaveLength(9)
  const first = vertices(shapes[0]!)
  expect(first).toHaveLength(6)
  const svg = renderSvg({ shapes, opacity: 1 })
  expect(svg.match(/<polygon points="([^"]+)"/)?.[1]?.split(' ')).toHaveLength(6)
  for (const i of [1, 3]) {
    const neighbor = vertices(shapes[i]!)
    const shared = first.filter((a) => neighbor.some((b) => distance(a, b) < 1e-9))
    expect(shared).toHaveLength(2)
    expect(distance(shared[0]!, shared[1]!)).toBeCloseTo(distance(first[0]!, first[1]!))
  }
})

it('六类常见图形可以单独居中绘制，多枚图形沿圆周分布', () => {
  expect(basicShapes.run({ count: 1, shapeType: 0 }).shapes).toMatchObject([
    { kind: 'circle', cx: 0, cy: 0, r: 240 },
  ])
  for (const [i, n] of [3, 4, 5, 6, 4].entries()) {
    const result = basicShapes.run({ count: 1, shapeType: i + 1 })
    const points = vertices(result.shapes[0]!)
    expect(points).toHaveLength(n)
    if (n === 4) {
      const ratio = distance(points[0]!, points[2]!) / distance(points[1]!, points[3]!)
      expect(ratio).toBeCloseTo(i === 4 ? 2 : 1)
    }
  }
  expect(basicShapes.run({ count: 2, orbit: 25 }).shapes).toMatchObject([
    { cy: -60, r: 180 },
    { cy: 60, r: 180 },
  ])
})

it('嵌套层的外接半径等距收缩至内径比，逐层反向转动', () => {
  const { shapes } = nestedShapes.run({ count: 3, sides: 6, innerRatio: 25, twist: -45 })
  const starts = shapes.map((s) => vertices(s)[0]!)
  for (const [i, p] of starts.entries()) expect(Math.hypot(p.x, p.y)).toBeCloseTo(240 - 90 * i)
  expect(starts[2]!.x).toBeCloseTo(-60)
  expect(starts[2]!.y).toBeCloseTo(0)
})

it('射线整圈不重复终点，半圈保留两端且起伏只改变外端位置', () => {
  const full = rays.run({ count: 4, innerRatio: 50, lobes: 2, modulation: 50 })
  expect(full.shapes).toMatchObject([
    { x1: 0, y1: -120, y2: -240 },
    { x1: 120, x2: 180 },
    { y1: 120, y2: 240 },
    { x1: -120, x2: -180 },
  ])
  const half = rays.run({ count: 3, sweep: 180, modulation: 0 })
  expect(half.shapes).toMatchObject([{ y2: -240 }, { x2: 240 }, { y2: 240 }])
})

it('星环交替使用星尖与星谷半径，每颗星在 SVG 中只生成一个闭合路径', () => {
  const result = starRing.run({ count: 6, tips: 7, starScale: 25, valley: 40, spin: 21 })
  const star = result.shapes[0]!
  if (star.kind !== 'bezier') throw new Error('缺少星形路径')
  expect(star.segments).toHaveLength(14)
  expect(star.segments.at(-1)!.end).toEqual(star.start)
  for (const [i, segment] of star.segments.entries())
    expect(distance({ x: 0, y: -180 }, segment.end)).toBeCloseTo(i % 2 ? 60 : 24)
  expect(renderSvg(result).match(/<path d="M[^"]+Z"/g)).toHaveLength(6)
})

for (const plugin of [polygonGrid, basicShapes, nestedShapes, rays, starRing]) {
  it(plugin.name + ' 的组合边界可按种子复现并输出有限矢量', () => {
    for (const edge of ['min', 'max'] as const) {
      const params = Object.fromEntries(
        Object.entries(plugin.parameters).map(([k, v]) => [k, v[edge]]),
      )
      const result = plugin.run(params, 0xffffffff)
      expect(result.shapes.length).toBeGreaterThan(0)
      expect(result.shapes.length).toBeLessThanOrEqual(2100)
      const svg = renderSvg(result)
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<image/)
      expect(renderSvg(plugin.run(params, 0xffffffff))).toBe(svg)
      if (edge === 'max') expect(renderSvg(plugin.run(params, 0))).not.toBe(svg)
    }
  })
}
