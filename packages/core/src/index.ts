export const appName = 'AstralGraphics'
export interface GeneratorInfo {
  readonly id: string
  readonly name: string
  readonly formats: readonly ('svg' | 'png' | 'json')[]
}

export interface NumberParameter {
  readonly min: number
  readonly max: number
  readonly default: number
  readonly integer?: boolean
}

export type ParameterSchema = Readonly<Record<string, NumberParameter>>
export type ParameterValues<S extends ParameterSchema> = { readonly [K in keyof S]: number }

export interface GeneratorPlugin<S extends ParameterSchema, Geometry> extends GeneratorInfo {
  readonly version: string
  readonly parameters: S
  readonly renderers: readonly ('svg' | 'canvas')[]
  readonly presets: Readonly<Record<string, Partial<ParameterValues<S>>>>
  readonly animated: boolean
  readonly generate: (params: ParameterValues<S>, random: () => number) => Geometry
}

export function resolveParameters<S extends ParameterSchema>(
  schema: S,
  input: unknown = {},
): ParameterValues<S> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Expected parameter object')
  const prototype = Object.getPrototypeOf(input)
  if (prototype !== null && prototype !== Object.prototype)
    throw new TypeError('Expected plain parameter object')
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(schema, key)) throw new TypeError('Unknown parameter: ' + key)
  }
  const values: Record<string, number> = Object.create(null)
  for (const [key, rule] of Object.entries(schema)) {
    const valid = (v: unknown): v is number =>
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= rule.min &&
      v <= rule.max &&
      (!rule.integer || Number.isSafeInteger(v))
    if (!Number.isFinite(rule.min) || !Number.isFinite(rule.max) || !valid(rule.default))
      throw new RangeError('Invalid parameter schema: ' + key)
    const value = Object.hasOwn(input, key) ? (input as Record<string, unknown>)[key] : rule.default
    if (!valid(value)) throw new RangeError('Invalid parameter: ' + key)
    values[key] = value
  }
  return values as ParameterValues<S>
}

// Mulberry32. Each generation owns its random stream, including seed zero.
export function seededRandom(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Expected uint32 seed')
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000
  }
}

export function generate<S extends ParameterSchema, Geometry>(
  plugin: GeneratorPlugin<S, Geometry>,
  input: unknown = {},
  seed = 0,
): Geometry {
  return plugin.generate(resolveParameters(plugin.parameters, input), seededRandom(seed))
}

export type { Geometry, Shape, Point, CubicSegment } from './geometry'
