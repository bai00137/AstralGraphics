import { fields } from './fields'
import type { ParameterFile } from './parameters'
import type { ParameterSchema } from '@astral/core'
import { catalog } from '@astral/generators'
import type { Layer, Scene } from './scene'

export type Port = { layer: number; key: string }
export type Link = { from: Port; to: Port; scale: number; offset: number }
export const MAX_LINKS = 64

const discreteKeys = ['shapeType', 'toneField', 'glyphField'] as const
export type DiscreteKey = (typeof discreteKeys)[number]
const enums = new Set<string>(discreteKeys)

export function isEqualStep(file: ParameterFile, step = file.parameters.step) {
  return (
    file.generatorId === 'radial-array' &&
    step !== undefined &&
    Math.abs(step - 360 / file.parameters.count!) < 1e-9
  )
}

export function followsCount(layer: Layer) {
  return !layer.fixedStep && isEqualStep(layer.file) && !layer.keys?.some((k) => k.key === 'step')
}

export function isDiscrete(key: string) {
  return enums.has(key)
}

function parameter(layer: Layer, key: string) {
  const schema: ParameterSchema | undefined = catalog.get(layer.file.generatorId)?.parameters
  if (!schema || key === 'seed' || !Object.hasOwn(schema, key))
    throw new TypeError('未知的连接参数')
  return schema[key]!
}

export function portType(layer: Layer, key: string): string {
  if (key === 'color') return 'color'
  const rule = parameter(layer, key)
  return isDiscrete(key) ? key : rule.integer ? 'integer' : 'number'
}

export function isNumericPortType(type: string) {
  return type === 'number' || type === 'integer'
}

function port(value: unknown, layers: readonly Layer[]): Port {
  fields(value, ['layer', 'key'], '端口')
  const { layer, key } = value
  if (typeof layer !== 'number' || !Number.isInteger(layer) || layer < 0 || layer >= layers.length)
    throw new RangeError('连接图层编号无效')
  if (typeof key !== 'string') throw new TypeError('连接参数名称无效')
  return { layer, key }
}

export function validateLinks(input: unknown, layers: readonly Layer[]): Link[] {
  if (!Array.isArray(input) || input.length > MAX_LINKS)
    throw new RangeError('每幅图版最多 ' + MAX_LINKS + ' 条连接')
  const links = Array.from(input, (entry: unknown) => {
    fields(entry, ['from', 'to', 'scale', 'offset'], '连接')
    const from = port(entry.from, layers)
    const to = port(entry.to, layers)
    const { scale, offset } = entry
    if (
      typeof scale !== 'number' ||
      !Number.isFinite(scale) ||
      Math.abs(scale) > 100 ||
      typeof offset !== 'number' ||
      !Number.isFinite(offset) ||
      Math.abs(offset) > 10000
    )
      throw new RangeError('连接倍率须在 ±100 内，偏移须在 ±10000 内')
    const source = portType(layers[from.layer]!, from.key)
    const target = portType(layers[to.layer]!, to.key)
    if (!isNumericPortType(source) || !isNumericPortType(target)) {
      if (source !== target) throw new TypeError('连接端口类型不兼容')
      if (scale !== 1 || offset !== 0) throw new TypeError('颜色和枚举仅支持直接连接')
    }
    if (id(from) === id(to)) throw new TypeError('参数不能连接到自身')
    return { from, to, scale, offset }
  })
  ordered(links, layers)
  return links
}

function id(port: Port) {
  return port.layer + ':' + port.key
}

// A radial step always depends on count for cycle checks, even if a key or
// explicit input overrides it today. Detaching that input must remain safe.
function ordered(links: readonly Link[], layers: readonly Layer[]) {
  const inputs = new Map<string, Link>()
  for (const link of links) {
    const target = id(link.to)
    if (inputs.has(target)) throw new TypeError('同一参数只能有一个输入连接')
    inputs.set(target, link)
  }
  const visiting = new Set<string>()
  const done = new Set<string>()
  const order: (Link | { autoStep: number })[] = []
  function visit(target: Port) {
    const key = id(target)
    if (done.has(key)) return
    if (visiting.has(key)) throw new TypeError('参数连接形成循环')
    visiting.add(key)
    const link = inputs.get(key)
    const layer = layers[target.layer]!
    const { file, keys } = layer
    if (target.key === 'step' && file.generatorId === 'radial-array') {
      const count = { layer: target.layer, key: 'count' }
      visit(count)
      if (
        !link &&
        (inputs.has(id(count)) || keys?.some((k) => k.key === 'count')) &&
        followsCount(layer)
      )
        order.push({ autoStep: target.layer })
    }
    if (link) {
      visit(link.from)
      order.push(link)
    }
    visiting.delete(key)
    done.add(key)
  }
  for (const link of links) visit(link.to)
  layers.forEach(({ file }, layer) => {
    if (file.generatorId === 'radial-array') visit({ layer, key: 'step' })
  })
  return order
}

// Only the layer wrappers belong to the snapshot. The underlying parameter
// files may still be shared with the base scene or other layers.
export function applyLinks(scene: Scene, layers: Layer[]) {
  for (const op of ordered(scene.links ?? [], scene.layers)) {
    if ('autoStep' in op) {
      const target = layers[op.autoStep]!
      const { file } = target
      target.file = {
        ...file,
        parameters: { ...file.parameters, step: 360 / file.parameters.count! },
      }
      continue
    }
    const { from, to, scale, offset } = op
    const source = layers[from.layer]!.file
    const target = layers[to.layer]!
    const { file } = target
    if (to.key === 'color') {
      target.file = { ...file, frame: { ...file.frame, color: source.frame.color } }
    } else {
      const rule = parameter(target, to.key)
      const value = source.parameters[from.key]! * scale + offset
      const clamped = Math.max(rule.min, Math.min(rule.max, value))
      target.file = {
        ...file,
        parameters: { ...file.parameters, [to.key]: rule.integer ? Math.round(clamped) : clamped },
      }
    }
  }
}

// Follow the same order as sampling. A driven input masks its own track.
// This checks track reachability, not whether two rendered frames differ.
export function hasAnimatedOutput(scene: Scene) {
  const tracks = scene.layers.map(({ keys }) => new Set(keys?.map((k) => k.key)))
  for (const op of ordered(scene.links ?? [], scene.layers)) {
    if ('autoStep' in op) {
      const layer = tracks[op.autoStep]!
      if (layer.has('count')) layer.add('step')
    } else {
      const { from, to, scale } = op
      const layer = tracks[to.layer]!
      if (scale !== 0 && tracks[from.layer]!.has(from.key)) layer.add(to.key)
      else layer.delete(to.key)
    }
  }
  return scene.layers.some((layer, i) => layer.visible && tracks[i]!.size > 0)
}
