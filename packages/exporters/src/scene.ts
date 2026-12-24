import { fields } from './fields'
import { catalog } from '@astral/generators'
import { renderCanvas, renderSvgGroup, resolveRenderOptions } from '@astral/renderer'
import {
  type Timeline,
  type Keyframe,
  validateTimeline,
  validateKeys,
  sampleScene,
} from './timeline'
import { type Link, validateLinks } from './links'
import { createExportCanvas, encodePng } from './images'
import { parseParameters, validateParameterFile, type ParameterFile } from './parameters'

export const MAX_LAYERS = 16
export const MAX_SCENE_BYTES = 1024 * 1024
const format = 'astralgraphics.plate'

export type Layer = {
  file: ParameterFile
  visible: boolean
  locked: boolean
  keys?: Keyframe[]
  fixedStep?: true
}

export function layerFields(
  input: unknown,
  timed: boolean,
  allowFixed: boolean,
  resource: 'file' | 'resource',
) {
  const keys = [resource, 'visible', 'locked']
  if (timed && input != null && Object.hasOwn(input, 'keys')) keys.push('keys')
  if (allowFixed && input != null && Object.hasOwn(input, 'fixedStep')) keys.push('fixedStep')
  return keys
}

export function sceneVersion(scene: Scene) {
  if (scene.layers.some((layer) => layer.fixedStep)) return 4
  return scene.links ? 3 : scene.timeline ? 2 : 1
}
export type Scene = { layers: Layer[]; index: number; timeline?: Timeline; links?: Link[] }
type Frame = { width: number; height: number; scale: number }

export function validateScene(
  layers: unknown,
  index: unknown,
  timing?: unknown,
  links?: unknown,
  allowFixed = true,
): Scene {
  const timeline = timing === undefined ? undefined : validateTimeline(timing)
  if (!Array.isArray(layers) || layers.length < 1 || layers.length > MAX_LAYERS)
    throw new RangeError('图版必须包含 1 到 ' + MAX_LAYERS + ' 个图层')
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= layers.length)
    throw new RangeError('选中的图层编号无效')
  const checked = Array.from(layers, (layer: unknown) => {
    fields(layer, layerFields(layer, !!timeline, allowFixed, 'file'))
    const { file, visible, locked } = layer
    if (typeof visible !== 'boolean' || typeof locked !== 'boolean')
      throw new TypeError('图层的可见或锁定状态无效')
    const checkedLayer: Layer = { file: validateParameterFile(file), visible, locked }
    if (Object.hasOwn(layer, 'fixedStep')) {
      if (layer.fixedStep !== true || checkedLayer.file.generatorId !== 'radial-array')
        throw new TypeError('固定步长仅适用于环形排列')
      checkedLayer.fixedStep = true
    }
    if (timeline && Object.hasOwn(layer, 'keys'))
      checkedLayer.keys = validateKeys(layer.keys, checkedLayer.file, timeline)
    return checkedLayer
  })
  const { width, height, scale } = checked[0]!.file.frame
  if (
    checked.some(
      ({ file: { frame } }) =>
        frame.width !== width || frame.height !== height || frame.scale !== scale,
    )
  )
    throw new RangeError('同一图版的图层必须使用相同的画幅尺寸和缩放')
  const scene: Scene = { layers: checked, index }
  if (timeline) scene.timeline = timeline
  if (links !== undefined) {
    const connections = validateLinks(links, checked)
    if (connections.length) scene.links = connections
  }
  return scene
}

function limit(text: string) {
  if (
    text.length > MAX_SCENE_BYTES ||
    new globalThis.TextEncoder().encode(text).length > MAX_SCENE_BYTES
  )
    throw new RangeError('图版文件不能超过 1 MiB')
}

export function serializeScene(scene: Scene): string {
  const checked = validateScene(scene.layers, scene.index, scene.timeline, scene.links)
  const plate = {
    format,
    version: sceneVersion(checked),
    ...checked,
  }
  const text = JSON.stringify(plate, null, 2) + '\n'
  limit(text)
  return text
}

export function parseScene(text: string): Scene {
  limit(text)
  let plate: unknown
  try {
    plate = JSON.parse(text)
  } catch {
    throw new SyntaxError('无法解析 JSON，请检查图版文件')
  }
  if (
    plate &&
    typeof plate === 'object' &&
    'format' in plate &&
    plate.format === 'astralgraphics.parameters'
  )
    return { layers: [{ file: parseParameters(text), visible: true, locked: false }], index: 0 }
  const keys = ['format', 'version', 'layers', 'index']
  if (plate && typeof plate === 'object' && 'version' in plate) {
    if (
      plate.version === 2 ||
      ((plate.version === 3 || plate.version === 4) && Object.hasOwn(plate, 'timeline'))
    )
      keys.push('timeline')
    if (plate.version === 3 || (plate.version === 4 && Object.hasOwn(plate, 'links')))
      keys.push('links')
  }
  fields(plate, keys)
  const { version } = plate
  if (plate.format !== format || (version !== 1 && version !== 2 && version !== 3 && version !== 4))
    throw new TypeError('不支持的图版格式或版本')
  const scene = validateScene(plate.layers, plate.index, plate.timeline, plate.links, version === 4)
  if (version === 4 && sceneVersion(scene) !== 4) throw new TypeError('版本 4 图版缺少固定步长')
  if (Object.hasOwn(plate, 'links') && !scene.links) throw new TypeError('图版连接表不能为空')
  return scene
}

function visibleFiles(scene: Scene) {
  const checked = validateScene(scene.layers, scene.index, scene.timeline, scene.links)
  const snapshot = checked.links || checked.timeline ? sampleScene(checked, 0) : checked
  const files = snapshot.layers.filter((layer) => layer.visible)
  if (!files.length) throw new Error('请先显示至少一个图层')
  return files.map((layer) => layer.file)
}

function generate(file: ParameterFile, target: 'png' | 'svg') {
  const plugin = catalog.get(file.generatorId)
  if (
    !plugin?.formats.includes(target) ||
    !plugin.renderers.includes(target === 'png' ? 'canvas' : 'svg')
  )
    throw new Error('图层不支持此导出格式')
  return plugin.run(file.parameters, file.seed)
}

export function renderSceneSvg(scene: Scene, frame: Frame): string {
  const { width, height, scale } = resolveRenderOptions(frame)
  const groups = visibleFiles(scene).map((file) =>
    renderSvgGroup(generate(file, 'svg'), { width, height, scale, color: file.frame.color }),
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${groups.join('')}</svg>`
}

export async function encodeScene(
  scene: Scene,
  target: 'svg' | 'png' | 'json',
  frame: Frame,
  multiplier = 1,
): Promise<Blob> {
  if (target === 'json')
    return new globalThis.Blob([serializeScene(scene)], { type: 'application/json;charset=utf-8' })
  if (target === 'svg')
    return new globalThis.Blob([renderSceneSvg(scene, frame)], {
      type: 'image/svg+xml;charset=utf-8',
    })
  if (target !== 'png') throw new TypeError('不支持此导出格式')
  return encodeLayers(visibleFiles(scene), frame, multiplier)
}

// Reuse only within a single frozen export. A new animation gets its own surfaces.
type AnimationSurfaces = {
  canvas: HTMLCanvasElement
  buffer?: HTMLCanvasElement
  overlay?: ParameterFile
  previousBase?: ParameterFile
  background?: { canvas: HTMLCanvasElement; file: ParameterFile }
}
export function animationSurfaces(): AnimationSurfaces {
  return { canvas: createExportCanvas() }
}

export const MAX_PARALLEL_PIXELS = 1200 * 1200

export function sameLayer(a: ParameterFile, b: ParameterFile) {
  // Sampling preserves the validated schema, canvas dimensions and scale.
  return (
    a === b ||
    (a.generatorId === b.generatorId &&
      a.seed === b.seed &&
      a.frame.color === b.frame.color &&
      Object.keys(a.parameters).every((key) => a.parameters[key] === b.parameters[key]))
  )
}

export function encodeLayers(
  files: ParameterFile[],
  frame: Frame,
  multiplier: number,
  surfaces?: AnimationSurfaces,
  snapshot?: (canvas: HTMLCanvasElement) => Promise<Blob>,
) {
  return encodePng(
    frame,
    multiplier,
    (canvas, scaled) => {
      function draw(target: HTMLCanvasElement, file: ParameterFile) {
        renderCanvas(target, generate(file, 'png'), { ...scaled, color: file.frame.color })
      }
      const base = files[0]!
      // Allocate a third surface only after observing a repeated background.
      // Never merge overlapping layers: opacity and layer order must be exact.
      if (
        files.length > 1 &&
        surfaces?.previousBase &&
        scaled.width * scaled.height <= MAX_PARALLEL_PIXELS &&
        sameLayer(base, surfaces.previousBase)
      ) {
        if (!surfaces.background || !sameLayer(base, surfaces.background.file)) {
          const backing = surfaces.background?.canvas ?? createExportCanvas()
          draw(backing, base)
          surfaces.background = { canvas: backing, file: base }
        }
        canvas.width = scaled.width
        canvas.getContext('2d')!.drawImage(surfaces.background.canvas, 0, 0)
      } else draw(canvas, base)
      if (files.length === 1) return
      const buffer = surfaces?.buffer ?? createExportCanvas()
      if (surfaces) {
        surfaces.previousBase = base
        surfaces.buffer = buffer
      }
      for (const file of files.slice(1)) {
        if (!surfaces?.overlay || !sameLayer(file, surfaces.overlay)) {
          draw(buffer, file)
          if (surfaces) surfaces.overlay = file
        }
        canvas.getContext('2d')!.drawImage(buffer, 0, 0)
      }
    },
    surfaces?.canvas,
    snapshot,
  )
}
