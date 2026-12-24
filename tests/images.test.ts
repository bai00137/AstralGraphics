import { afterEach, expect, it, vi } from 'vitest'
import { catalog } from '../packages/generators/src'
import { exportPng, exportSvg } from '../packages/exporters/src/images'
import { renderSvg } from '../packages/renderer/src'

afterEach(() => vi.unstubAllGlobals())

const frame = { width: 640, height: 400, scale: 0.65, color: '#456789' }
const empty = { shapes: [], opacity: 1 }

for (const [id, plugin] of catalog) {
  it(id + ' 的 SVG 文件保留独立矢量图元和透明度', async () => {
    const geometry = plugin.run({ opacity: 45 }, 123)
    const blob = exportSvg(geometry, frame)
    expect(blob.type).toBe('image/svg+xml;charset=utf-8')
    const svg = await blob.text()
    expect(svg).toBe(renderSvg(geometry, frame))
    expect(svg.match(/<(circle|path|line|polyline|polygon) /g)).toHaveLength(geometry.shapes.length)
    expect(svg).not.toMatch(/<image|<foreignObject|base64|href=/)
  })
}

function stubCanvas(toBlob: HTMLCanvasElement['toBlob']) {
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
  }
  const canvas = { getContext: vi.fn(() => ctx), toBlob, width: 0, height: 0 }
  vi.stubGlobal('document', { createElement: () => canvas })
  return { canvas, ctx }
}

it.each([1, 2, 4])('PNG %i 倍同步放大尺寸、原点和几何', async (n) => {
  const encoded = new globalThis.Blob(['stub'], { type: 'image/png' })
  const { canvas, ctx } = stubCanvas((done, type) => {
    expect(type).toEqual('image/png')
    done(encoded)
  })
  expect(await exportPng(empty, frame, n)).toBe(encoded)
  expect(canvas.getContext).toHaveBeenNthCalledWith(1, '2d', { willReadFrequently: true })
  expect([canvas.width, canvas.height]).toEqual([640 * n, 400 * n])
  expect(ctx.translate).toHaveBeenCalledWith(320 * n, 200 * n)
  expect(ctx.scale).toHaveBeenCalledWith(0.65 * n, 0.65 * n)
})

it('绘制前拒绝非法幅面、倍率、超大图片和缺失的浏览器环境', async () => {
  expect(() => exportSvg(empty, { width: 0 })).toThrow(/画幅/)
  await expect(exportPng(empty, { scale: Infinity })).rejects.toThrow(/画幅/)
  await expect(exportPng(empty, {}, 3)).rejects.toThrow(/倍率/)
  await expect(exportPng(empty, { height: 2049 }, 4)).rejects.toThrow(/8192/)
  await expect(exportPng(empty)).rejects.toThrow(/浏览器/)
})

it('PNG 编码失败、空结果或错误 MIME 均不返回文件', async () => {
  for (const blob of [
    null,
    new globalThis.Blob([], { type: 'image/png' }),
    new globalThis.Blob(['wrong']),
  ]) {
    stubCanvas((done) => done(blob))
    await expect(exportPng(empty)).rejects.toThrow(/编码失败/)
  }
  stubCanvas(() => {
    throw new Error('encoder unavailable')
  })
  await expect(exportPng(empty)).rejects.toThrow(/编码失败/)
})
