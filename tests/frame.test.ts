import { expect, it, vi } from 'vitest'
import type { Geometry, Shape } from '../packages/core/src'
import { renderSvg, renderCanvas } from '../packages/renderer/src'

const empty = { shapes: [], opacity: 1 }
it('两端在绘制前拒绝无效画幅、缩放、颜色和透明度', () => {
  const target = { getContext: vi.fn() } as unknown as HTMLCanvasElement
  for (const options of [
    { width: 0 },
    { height: 1.5 },
    { width: 8193 },
    { scale: Infinity },
    { scale: -1 },
    { color: 'red"' },
  ]) {
    expect(() => renderSvg(empty, options)).toThrow()
    expect(() => renderCanvas(target, empty, options)).toThrow()
  }
  for (const opacity of [NaN, -0.01, 1.01]) {
    expect(() => renderSvg({ ...empty, opacity })).toThrow(RangeError)
    expect(() => renderCanvas(target, { ...empty, opacity })).toThrow(RangeError)
  }
  expect(target.getContext).not.toHaveBeenCalled()
})
it('两端拒绝非有限坐标、非法路径和不匹配的描边', () => {
  const target = { getContext: vi.fn() } as unknown as HTMLCanvasElement
  for (const shape of [
    { kind: 'circle', cx: 0, cy: 0, r: 3 },
    { kind: 'dot', cx: 0, cy: 0, r: 3, weight: 2 },
    { kind: 'dot', cx: 0, cy: Infinity, r: 3 },
    { kind: 'line', x1: 0, x2: 1, y1: 0, y2: 0, weight: 0 },
    { kind: 'polyline', points: [{ x: 1, y: 2 }], weight: 1 },
    { kind: 'bezier', start: { x: 0, y: 0 }, segments: [] },
  ]) {
    const bad: Geometry = { shapes: [shape as Shape], opacity: 1 }
    expect(() => renderSvg(bad)).toThrow()
    expect(() => renderCanvas(target, bad)).toThrow()
  }
  expect(target.getContext).not.toHaveBeenCalled()
})
