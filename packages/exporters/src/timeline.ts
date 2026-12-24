import type { ParameterSchema } from '@astral/core'
import { fields } from './fields'
import { catalog } from '@astral/generators'
import { applyLinks, isDiscrete } from './links'
import type { ParameterFile } from './parameters'
import type { Layer, Scene } from './scene'

export type Timeline = { fps: number; frames: number }
export type Keyframe = {
  frame: number
  key: string
  value: number
  easing: 'linear' | 'smooth' | 'hold'
}
export const DEFAULT_TIMELINE = Object.freeze({ fps: 24, frames: 48 })
export const MAX_KEYS = 96

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

export function validateTimeline(value: unknown): Timeline {
  fields(value, ['fps', 'frames'], '时间轴')
  if (!inRange(value.fps, 1, 60) || !inRange(value.frames, 2, 240))
    throw new RangeError('时间轴需要 1 至 60 的整数帧率和 2 至 240 个整帧')
  return { fps: value.fps, frames: value.frames }
}

export function validateKeys(input: unknown, file: ParameterFile, timeline: Timeline): Keyframe[] {
  if (!Array.isArray(input) || input.length > MAX_KEYS) throw new RangeError('每层最多 96 个关键帧')
  const schema: ParameterSchema | undefined = catalog.get(file.generatorId)?.parameters
  if (!schema) throw new TypeError('未找到关键帧对应的生成器')
  const used = new Set<string>()
  return Array.from(input, (entry: unknown) => {
    fields(entry, ['frame', 'key', 'value', 'easing'], '关键帧')
    const { frame, key, value, easing } = entry
    if (!inRange(frame, 0, timeline.frames - 1)) throw new RangeError('关键帧位置越界')
    if (typeof key !== 'string' || !Object.hasOwn(schema, key))
      throw new TypeError('未知关键帧参数')
    const rule = schema[key]!
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < rule.min ||
      value > rule.max ||
      (rule.integer && !Number.isInteger(value))
    )
      throw new RangeError('关键帧参数值无效')
    if (easing !== 'linear' && easing !== 'smooth' && easing !== 'hold')
      throw new TypeError('不支持的关键帧插值方式')
    const id = key + '@' + frame
    if (used.has(id)) throw new TypeError('同一参数在同一帧只能有一个关键帧')
    used.add(id)
    return { frame, key, value, easing }
  })
}

type Bracket = { left?: Keyframe; right?: Keyframe }
function interpolate({ left, right }: Bracket, frame: number) {
  if (!left) return right!.value
  if (!right || left.frame === frame || left.easing === 'hold' || isDiscrete(left.key))
    return left.value
  const t = (frame - left.frame) / (right.frame - left.frame)
  const weight = left.easing === 'smooth' ? t * t * (3 - 2 * t) : t
  return left.value + (right.value - left.value) * weight
}

function sampleLayer({ file, visible, locked, keys }: Layer, frame: number): Layer {
  if (!keys?.length) return { file, visible, locked }
  // Keys need not arrive sorted. Find the nearest neighbours without mutating history.
  const tracks = new Map<string, Bracket>()
  for (const item of keys) {
    const pair = tracks.get(item.key) ?? {}
    if (item.frame <= frame) {
      if (!pair.left || item.frame > pair.left.frame) pair.left = item
    } else if (!pair.right || item.frame < pair.right.frame) pair.right = item
    tracks.set(item.key, pair)
  }
  const schema: ParameterSchema = catalog.get(file.generatorId)!.parameters
  const parameters = { ...file.parameters }
  for (const [key, pair] of tracks) {
    const rule = schema[key]!
    const value = interpolate(pair, frame)
    parameters[key] = Math.max(
      rule.min,
      Math.min(rule.max, rule.integer ? Math.round(value) : value),
    )
  }
  return { file: { ...file, parameters }, visible, locked }
}

// The caller supplies a validated scene. Neither the cursor nor playback changes its base values.
export function sampleScene(scene: Scene, frame: number): Scene {
  const { frames } = scene.timeline ?? DEFAULT_TIMELINE
  if (!inRange(frame, 0, frames - 1)) throw new RangeError('采样帧位置越界')
  const layers = scene.layers.map((layer) => sampleLayer(layer, frame))
  applyLinks(scene, layers)
  return { index: scene.index, layers }
}
