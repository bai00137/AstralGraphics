import { expect, it, vi } from 'vitest'
import { catalog } from '../packages/generators/src'
import { renderCanvas } from '../packages/renderer/src/canvas'

it('22 种生成器依次绘制，半透明仅在整组绘制后合成', () => {
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    resetTransform: vi.fn(),
    fillRect: vi.fn(),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  const shapes = [...catalog.values()].flatMap((plugin) => plugin.run().shapes)
  renderCanvas(canvas, { shapes, opacity: 0.5 }, { width: 800, height: 500, scale: 0.75 })
  expect([canvas.width, canvas.height]).toEqual([800, 500])
  expect(ctx.translate).toHaveBeenCalledWith(400, 250)
  expect(ctx.scale).toHaveBeenCalledWith(0.75, 0.75)
  const filled = shapes.filter(({ kind }) => kind === 'dot' || kind === 'bezier')
  expect(ctx.stroke).toHaveBeenCalledTimes(shapes.length - filled.length)
  expect(ctx.fill).toHaveBeenCalledTimes(filled.length)
  expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(96 + 12 * 10)
  const closed = shapes.filter((s) => {
    if (s.kind !== 'polyline' || s.points.length < 4) return false
    const first = s.points[0]!,
      last = s.points.at(-1)!
    return first.x === last.x && first.y === last.y
  })
  const roundsAndCurves = shapes.filter(
    ({ kind }) => kind === 'circle' || kind === 'dot' || kind === 'bezier',
  )
  expect(ctx.closePath).toHaveBeenCalledTimes(roundsAndCurves.length + closed.length)
  expect(ctx.globalCompositeOperation).toBe('source-in')
  expect(ctx.globalAlpha).toBe(0.5)
  expect(ctx.fillRect).toHaveBeenCalledExactlyOnceWith(0, 0, 800, 500)
  expect(ctx.fillRect).toHaveBeenCalledAfter(ctx.stroke)
  expect(ctx.fillRect).toHaveBeenCalledAfter(ctx.fill)
  expect(ctx.restore).toHaveBeenCalledAfter(ctx.fillRect)
})

it('不透明细线也用最终覆盖率重新着色，避免相交处累计舍入', () => {
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    resetTransform: vi.fn(),
    fillRect: vi.fn(),
    globalAlpha: 0,
    globalCompositeOperation: '',
    fillStyle: '',
  }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  renderCanvas(
    canvas,
    { opacity: 1, shapes: [{ kind: 'line', x1: 0, y1: 0, x2: 1, y2: 1, weight: 0.5 }] },
    { color: '#a44523' },
  )
  expect(ctx.globalAlpha).toBe(1)
  expect(ctx.fillStyle).toBe('#a44523')
  expect(ctx.globalCompositeOperation).toBe('source-in')
  expect(ctx.fillRect).toHaveBeenCalledAfter(ctx.stroke)
})

it('无法获得 2D 上下文时报告错误', () => {
  const canvas = { getContext: () => null } as unknown as HTMLCanvasElement
  expect(() => renderCanvas(canvas, { shapes: [], opacity: 1 })).toThrow(/Canvas 2D/)
})
