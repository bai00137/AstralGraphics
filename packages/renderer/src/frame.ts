import type { Geometry, Point, Shape } from '@astral/core'

export interface RenderOptions {
  width?: number
  height?: number
  scale?: number
  color?: string
}

function finite(...values: number[]) {
  if (!values.every(Number.isFinite)) throw new RangeError('Expected finite coordinates')
}

function positive(n: number) {
  if (!Number.isFinite(n) || n <= 0) throw new RangeError('Expected a positive length')
}

function point(p: Point) {
  finite(p.x, p.y)
}

// Generators repeat the first vertex to mark a closed outline.
export function closed(points: readonly Point[]) {
  const end = points.at(-1)!
  return points.length >= 4 && points[0]!.x === end.x && points[0]!.y === end.y
}

function validate(shape: Shape) {
  if (shape.kind === 'circle' || shape.kind === 'line' || shape.kind === 'polyline')
    positive(shape.weight)
  else if ('weight' in shape) throw new TypeError('Unexpected stroke on filled shape')
  switch (shape.kind) {
    case 'circle':
    case 'dot':
      finite(shape.cx, shape.cy)
      positive(shape.r)
      break
    case 'line':
      finite(shape.x1, shape.y1, shape.x2, shape.y2)
      break
    case 'polyline':
      if (shape.points.length < 2) throw new RangeError('Polyline needs two points')
      shape.points.forEach(point)
      break
    case 'bezier':
      point(shape.start)
      if (!shape.segments.length) throw new RangeError('Empty curve')
      for (const { c1, c2, end } of shape.segments) {
        point(c1)
        point(c2)
        point(end)
      }
      break
    default:
      throw new TypeError('Unknown shape')
  }
}

export const MAX_FRAME_SIDE = 8192

export function resolveRenderOptions(options: RenderOptions) {
  const { width = 640, height = 640, scale = 1, color = '#3a5bc2' } = options
  for (const size of [width, height]) {
    if (!Number.isInteger(size) || size < 1 || size > MAX_FRAME_SIDE)
      throw new RangeError('Expected dimensions in 1..' + MAX_FRAME_SIDE)
  }
  positive(scale)
  positive(Math.fround(scale))
  if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color))
    throw new TypeError('Expected #RRGGBB')
  return { width, height, scale, color }
}

export function resolveFrame(geometry: Geometry, options: RenderOptions) {
  const frame = resolveRenderOptions(options)
  finite(geometry.opacity)
  if (geometry.opacity < 0 || geometry.opacity > 1) throw new RangeError('Invalid opacity')
  for (const shape of geometry.shapes) validate(shape)
  return frame
}
