import type { Geometry, Point, Shape } from '@astral/core'
import { closed, resolveFrame, type RenderOptions } from './frame'

const point = ({ x, y }: Point) => `${x},${y}`

function element(shape: Shape, color: string): string {
  const paint =
    'weight' in shape
      ? `fill="none" stroke="${color}" stroke-width="${shape.weight}"`
      : `fill="${color}" stroke="none"`
  switch (shape.kind) {
    case 'circle':
    case 'dot':
      return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" ${paint}/>`
    case 'line':
      return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" ${paint}/>`
    case 'polyline':
      if (closed(shape.points))
        return `<polygon points="${shape.points.slice(0, -1).map(point).join(' ')}" ${paint}/>`
      return `<polyline points="${shape.points.map(point).join(' ')}" ${paint}/>`
    case 'bezier': {
      const curves = shape.segments.map(
        ({ c1, c2, end }) => `C${point(c1)} ${point(c2)} ${point(end)}`,
      )
      return `<path d="M${point(shape.start)}${curves.join('')}Z" ${paint}/>`
    }
  }
}

function elements(geometry: Geometry, color: string) {
  return geometry.shapes.map((shape) => element(shape, color)).join('')
}

export function renderSvgElements(geometry: Geometry, color: string) {
  resolveFrame(geometry, { color })
  return elements(geometry, color)
}

function group(geometry: Geometry, { width, height, scale, color }: Required<RenderOptions>) {
  const transform = `translate(${width / 2} ${height / 2}) scale(${scale})`
  return `<g transform="${transform}" opacity="${geometry.opacity}" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="4">${elements(geometry, color)}</g>`
}

export function renderSvgGroup(geometry: Geometry, options: RenderOptions = {}): string {
  return group(geometry, resolveFrame(geometry, options))
}

export function renderSvg(geometry: Geometry, options: RenderOptions = {}): string {
  const frame = resolveFrame(geometry, options)
  const { width, height } = frame
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${group(geometry, frame)}</svg>`
}
