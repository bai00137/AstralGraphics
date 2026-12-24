import type { Geometry } from '@astral/core'
import {
  renderCanvas,
  renderSvg,
  MAX_FRAME_SIDE,
  resolveRenderOptions,
  type RenderOptions,
} from '@astral/renderer'

export const PNG_MULTIPLIERS: readonly number[] = [1, 2, 4]

export function exportSvg(geometry: Geometry, frame: RenderOptions = {}): Blob {
  try {
    return new globalThis.Blob([renderSvg(geometry, frame)], {
      type: 'image/svg+xml;charset=utf-8',
    })
  } catch (cause) {
    throw new Error('无法生成 SVG，请检查图形和画幅。', { cause })
  }
}

export async function exportPng(
  geometry: Geometry,
  frame: RenderOptions = {},
  multiplier = 1,
): Promise<Blob> {
  return encodePng(frame, multiplier, (canvas, scaled) => renderCanvas(canvas, geometry, scaled))
}

export function createExportCanvas(): HTMLCanvasElement {
  if (!globalThis.document?.createElement)
    throw new Error('当前环境不支持 Canvas，请在浏览器中导出 PNG。')
  const canvas = globalThis.document.createElement('canvas')
  // The first context request controls the backing store. Prefer CPU readback
  // for exports, including the layer buffer, to reduce GPU-dependent edge drift.
  if (!canvas.getContext('2d', { willReadFrequently: true }))
    throw new Error('Canvas 2D context unavailable')
  return canvas
}

export async function encodePng(
  frame: RenderOptions,
  multiplier: number,
  draw: (canvas: HTMLCanvasElement, scaled: Required<RenderOptions>) => void,
  reusable?: HTMLCanvasElement,
  snapshot?: (canvas: HTMLCanvasElement) => Promise<Blob>,
): Promise<Blob> {
  if (!PNG_MULTIPLIERS.includes(multiplier)) throw new RangeError('PNG 倍率仅支持 1、2 或 4。')
  let base
  try {
    base = resolveRenderOptions(frame)
  } catch (cause) {
    throw new Error('无法生成 PNG，请检查图形和画幅。', { cause })
  }
  const width = base.width * multiplier
  const height = base.height * multiplier
  if (Math.max(width, height) > MAX_FRAME_SIDE)
    throw new RangeError('PNG 每边最多 ' + MAX_FRAME_SIDE + ' 像素，请调低倍率。')
  if (!globalThis.document?.createElement)
    throw new Error('当前环境不支持 Canvas，请在浏览器中导出 PNG。')

  try {
    const canvas = reusable ?? createExportCanvas()
    draw(canvas, {
      width,
      height,
      scale: base.scale * multiplier,
      color: base.color,
    })
    if (snapshot) return snapshot(canvas)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    if (!blob?.size || blob.type !== 'image/png') throw new Error('无效的 PNG 编码结果')
    return blob
  } catch (cause) {
    throw new Error('PNG 编码失败，请检查浏览器支持或调低倍率。', { cause })
  }
}
