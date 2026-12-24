import type { Geometry } from '@astral/core'
import { closed, resolveFrame, type RenderOptions } from './frame'

export function renderCanvas(
  canvas: HTMLCanvasElement,
  geometry: Geometry,
  options: RenderOptions = {},
): void {
  const { width, height, scale, color } = resolveFrame(geometry, options)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  // Reset even on same-size redraws to discard old pixels, transforms and clips.
  canvas.width = width
  if (canvas.height !== height) canvas.height = height
  if (geometry.opacity === 0) return

  ctx.save()
  try {
    ctx.translate(width / 2, height / 2)
    ctx.scale(scale, scale)
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'
    ctx.miterLimit = 4

    for (const shape of geometry.shapes) {
      ctx.beginPath()
      switch (shape.kind) {
        case 'circle':
        case 'dot':
          ctx.arc(shape.cx, shape.cy, shape.r, 0, 2 * Math.PI)
          ctx.closePath()
          break
        case 'line':
          ctx.moveTo(shape.x1, shape.y1)
          ctx.lineTo(shape.x2, shape.y2)
          break
        case 'polyline': {
          const loop = closed(shape.points)
          const vertices = loop ? shape.points.slice(0, -1) : shape.points
          vertices.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
          if (loop) ctx.closePath()
          break
        }
        case 'bezier':
          ctx.moveTo(shape.start.x, shape.start.y)
          for (const { c1, c2, end } of shape.segments)
            ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y)
          ctx.closePath()
          break
      }
      if ('weight' in shape) {
        ctx.lineWidth = shape.weight
        ctx.stroke()
      } else ctx.fill()
    }

    // Apply opacity once to the complete group, including overlapping strokes.
    if (geometry.shapes.length) {
      ctx.resetTransform()
      // Reapply the layer color through the coverage mask. Scaling the existing
      // premultiplied RGB instead compounds rounding at stroke intersections.
      ctx.globalCompositeOperation = 'source-in'
      ctx.globalAlpha = geometry.opacity
      ctx.fillRect(0, 0, width, height)
    }
  } finally {
    ctx.beginPath()
    ctx.restore()
  }
}
