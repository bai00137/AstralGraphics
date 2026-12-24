import { catalog } from '@astral/generators'
import { validateParameterFile, type ParameterFile } from './parameters'
import { fields } from './fields'
import {
  layerFields,
  sceneVersion,
  MAX_LAYERS,
  parseScene,
  validateScene,
  type Scene,
} from './scene'

export const MAX_PROJECT_BYTES = 4 * 1024 * 1024
const format = 'astralgraphics.project'

export type Project = { active: string; plates: { id: string; scene: Scene }[] }

function limit(text: string) {
  if (
    text.length > MAX_PROJECT_BYTES ||
    new globalThis.TextEncoder().encode(text).length > MAX_PROJECT_BYTES
  )
    throw new RangeError('工程文件不能超过 4 MiB')
}

function checkPlates(active: unknown, plates: unknown): asserts active is string {
  if (typeof active !== 'string' || !catalog.has(active)) throw new TypeError('当前图版编号无效')
  if (!Array.isArray(plates) || plates.length !== catalog.size)
    throw new RangeError('工程图版数量不匹配')
  const ids = new Set<string>()
  for (const plate of plates) {
    if (!catalog.has(plate?.id) || ids.has(plate.id)) throw new TypeError('图版编号无效或重复')
    ids.add(plate.id)
  }
}

export function serializeProject(project: Project): string {
  const { active } = project
  checkPlates(active, project.plates)
  const resources: ParameterFile[] = []
  const indices = new Map<string, number>()
  let version = 1
  const plates = project.plates.map(({ id, scene }) => {
    const checked = validateScene(scene.layers, scene.index, scene.timeline, scene.links)
    version = Math.max(version, sceneVersion(checked))
    const layers = checked.layers.map(({ file, visible, locked, keys, fixedStep }) => {
      // Validation rebuilds the parameter object in schema order, independent of input key order.
      const key = JSON.stringify(file)
      let resource = indices.get(key)
      if (resource === undefined) {
        resource = resources.length
        indices.set(key, resource)
        resources.push(file)
      }
      return { resource, visible, locked, keys, fixedStep }
    })
    return { id, index: checked.index, layers, timeline: checked.timeline, links: checked.links }
  })
  const text = JSON.stringify({ format, version, active, plates, resources }) + '\n'
  limit(text)
  return text
}

function decode(input: unknown): Project {
  fields(input, ['format', 'version', 'active', 'plates', 'resources'], '工程')
  const { active, plates, resources, version } = input
  if (input.format !== format || (version !== 1 && version !== 2 && version !== 3 && version !== 4))
    throw new TypeError('不支持的工程格式或版本')
  if (!Array.isArray(plates)) throw new TypeError('图版列表无效')
  checkPlates(active, plates)
  if (
    !Array.isArray(resources) ||
    resources.length < 1 ||
    resources.length > catalog.size * MAX_LAYERS
  )
    throw new RangeError('工程资源数量无效')
  const files = resources.map(validateParameterFile)
  if (new Set(files.map((file) => JSON.stringify(file))).size !== files.length)
    throw new TypeError('工程包含重复资源')
  const used = new Set<number>()
  const parsed = plates.map((plate: unknown) => {
    const timed = version >= 2 && plate != null && Object.hasOwn(plate, 'timeline')
    const linked = version >= 3 && plate != null && Object.hasOwn(plate, 'links')
    const keys = ['id', 'layers', 'index']
    if (timed) keys.push('timeline')
    if (linked) keys.push('links')
    fields(plate, keys)
    const { id, layers, index } = plate
    if (typeof id !== 'string' || !Array.isArray(layers) || layers.length > MAX_LAYERS)
      throw new TypeError('图版或图层数量无效')
    const expanded = layers.map((layer: unknown) => {
      fields(layer, layerFields(layer, timed, version === 4, 'resource'), '图层')
      const { resource, ...properties } = layer
      if (typeof resource !== 'number' || !Number.isInteger(resource) || !files[resource])
        throw new RangeError('图层资源引用无效')
      used.add(resource)
      return { file: files[resource], ...properties }
    })
    // Rebuild each file separately so editing one layer cannot mutate another reference.
    const scene = validateScene(expanded, index, plate.timeline, plate.links)
    if (linked && !scene.links) throw new TypeError('图版连接表不能为空')
    return { id, scene }
  })
  if (version === 2 && !parsed.some((p) => p.scene.timeline))
    throw new TypeError('版本 2 工程缺少时间轴')
  if (version === 3 && !parsed.some((p) => p.scene.links))
    throw new TypeError('版本 3 工程缺少连接')
  if (version === 4 && !parsed.some((p) => sceneVersion(p.scene) === 4))
    throw new TypeError('版本 4 工程缺少固定步长')
  if (used.size !== files.length) throw new TypeError('工程包含未使用的资源')
  return { active, plates: parsed }
}

function read(text: string): unknown {
  limit(text)
  try {
    return JSON.parse(text)
  } catch {
    throw new SyntaxError('无法解析 JSON，请检查文件内容')
  }
}

export function parseProject(text: string): Project {
  return decode(read(text))
}

export function parseDocument(text: string): Project | Scene {
  const input = read(text)
  if (input && typeof input === 'object' && 'format' in input && input.format === format)
    return decode(input)
  // Use the original text so legacy files retain their own UTF-8 byte limits.
  return parseScene(text)
}
