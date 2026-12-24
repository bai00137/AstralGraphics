import { generate } from '@astral/core'
import type {
  GeneratorPlugin,
  Geometry,
  ParameterSchema,
  ParameterValues,
  Point,
  Shape,
} from '@astral/core'

const common = {
  count: { min: 2, max: 160, default: 2, integer: true },
  radius: { min: 20, max: 320, default: 240 },
  angle: { min: -180, max: 180, default: 0 },
  x: { min: -320, max: 320, default: 0 },
  y: { min: -320, max: 320, default: 0 },
  growth: { min: -1, max: 1, default: 0 },
  jitter: { min: 0, max: 100, default: 0 },
  opacity: { min: 0, max: 100, default: 100 },
}
export const lineWeight = (value = 1.6) => ({ min: 0.2, max: 12, default: value })
type Schema<S extends ParameterSchema> = typeof common & S

function transform(shape: Shape, point: (x: number, y: number) => Point, scale: number): Shape {
  switch (shape.kind) {
    case 'dot':
    case 'circle': {
      const { x: cx, y: cy } = point(shape.cx, shape.cy)
      const round = { cx, cy, r: shape.r * scale }
      return shape.kind === 'dot'
        ? { kind: 'dot', ...round }
        : { kind: 'circle', ...round, weight: shape.weight * scale }
    }
    case 'line': {
      const { x: x1, y: y1 } = point(shape.x1, shape.y1)
      const { x: x2, y: y2 } = point(shape.x2, shape.y2)
      return { kind: 'line', x1, y1, x2, y2, weight: shape.weight * scale }
    }
    case 'polyline':
      return {
        kind: 'polyline',
        points: shape.points.map(({ x, y }) => point(x, y)),
        weight: shape.weight * scale,
      }
    case 'bezier': {
      const map = ({ x, y }: Point) => point(x, y)
      return {
        kind: 'bezier',
        start: map(shape.start),
        segments: shape.segments.map(({ c1, c2, end }) => ({
          c1: map(c1),
          c2: map(c2),
          end: map(end),
        })),
      }
    }
  }
}

type Pattern<S extends ParameterSchema> = {
  id: string
  name: string
  count: number
  minCount?: number
  maxCount?: number
  parameters: S
  presets: Record<string, [name: string, parameters: Partial<ParameterValues<Schema<S>>>]>
  draw: (p: ParameterValues<Schema<S>>, i: number, random: () => number) => Shape[]
  // Optional connections must use the final vertices, including per-slice jitter.
  connect?: (shapes: Shape[]) => Shape[]
}

export function definePattern<S extends ParameterSchema>(spec: Pattern<S>) {
  const { id, name, draw } = spec
  const entries = Object.entries(spec.presets)
  const presetNames: Readonly<Record<string, string>> = Object.fromEntries(
    entries.map(([key, [label]]) => [key, label]),
  )
  const parameters = {
    ...common,
    count: {
      ...common.count,
      min: spec.minCount ?? common.count.min,
      default: spec.count,
      max: spec.maxCount ?? common.count.max,
    },
    ...spec.parameters,
  }
  const plugin: GeneratorPlugin<Schema<S>, Geometry> = {
    id,
    name,
    parameters,
    presets: Object.fromEntries(entries.map(([key, [, values]]) => [key, values])),
    version: '1',
    animated: false,
    formats: ['svg', 'png', 'json'] as const,
    renderers: ['svg', 'canvas'] as const,
    generate(p, random: () => number): Geometry {
      const shapes: Shape[] = []
      const angle = (p.angle * Math.PI) / 180
      const cos = Math.cos(angle),
        sin = Math.sin(angle),
        base = p.radius / 240
      for (let i = 0; i < p.count; i++) {
        const group = draw(p, i, random)
        const dx = (random() - 0.5) * p.jitter,
          dy = (random() - 0.5) * p.jitter
        const growth = Math.max(0.03, 1 + (i * p.growth) / 100)
        const point = (x: number, y: number) => {
          const u = x * growth + dx,
            v = y * growth + dy
          return { x: p.x + base * (u * cos - v * sin), y: p.y + base * (u * sin + v * cos) }
        }
        for (const shape of group) shapes.push(transform(shape, point, base * growth))
      }
      return { shapes: spec.connect ? spec.connect(shapes) : shapes, opacity: p.opacity / 100 }
    },
  }
  // Bind the specific schema before plugins with different parameters share a catalog.
  return {
    ...plugin,
    presetNames,
    run: (input?: unknown, seed?: number) => generate(plugin, input, seed),
  }
}
