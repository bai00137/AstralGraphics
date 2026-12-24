import type { GeneratorInfo } from '@astral/core'
import { catalog } from '@astral/generators'
import { exportPng, exportSvg } from './images'
import { serializeParameters, validateParameterFile, type ParameterFile } from './parameters'

export { exportPng, exportSvg, PNG_MULTIPLIERS } from './images'
export {
  createParameterFile,
  parseParameters,
  serializeParameters,
  validateParameterFile,
  MAX_PARAMETER_BYTES,
  type ParameterFile,
} from './parameters'

export type ExportFormat = GeneratorInfo['formats'][number]

export async function encodeExport(
  file: ParameterFile,
  format: ExportFormat,
  multiplier = 1,
): Promise<Blob> {
  const plugin = catalog.get(file.generatorId)
  if (!plugin?.formats.includes(format)) throw new Error('生成器不支持此导出格式')
  if (format === 'json')
    return new globalThis.Blob([serializeParameters(file)], {
      type: 'application/json;charset=utf-8',
    })

  const renderer = format === 'png' ? 'canvas' : 'svg'
  if (!plugin.renderers.includes(renderer)) throw new Error('生成器不支持此渲染方式')
  const { parameters, seed, frame } = validateParameterFile(file)
  const geometry = plugin.run(parameters, seed)
  return format === 'png' ? exportPng(geometry, frame, multiplier) : exportSvg(geometry, frame)
}

export {
  parseScene,
  serializeScene,
  encodeScene,
  renderSceneSvg,
  MAX_LAYERS,
  MAX_SCENE_BYTES,
  type Layer,
  type Scene,
} from './scene'

export {
  MAX_PROJECT_BYTES,
  parseDocument,
  parseProject,
  serializeProject,
  type Project,
} from './project'

export {
  type Timeline,
  type Keyframe,
  validateTimeline,
  validateKeys,
  sampleScene,
  MAX_KEYS,
  DEFAULT_TIMELINE,
} from './timeline'

export { batchProblem, encodeBatch } from './batch'
export { encodeAnimation, animationProblem } from './animation'

export {
  type DiscreteKey,
  isDiscrete,
  followsCount,
  isEqualStep,
  type Port,
  type Link,
  MAX_LINKS,
  hasAnimatedOutput,
  isNumericPortType,
  portType,
  validateLinks,
} from './links'
