import { resolveParameters } from '@astral/core'
import { catalog } from '@astral/generators'
import { resolveRenderOptions, type RenderOptions } from '@astral/renderer'

export const MAX_PARAMETER_BYTES = 64 * 1024

export interface ParameterFile {
  format: 'astralgraphics.parameters'
  version: 1
  generatorId: string
  generatorVersion: string
  seed: number
  parameters: Record<string, number>
  frame: Required<RenderOptions>
}

function fields(
  input: unknown,
  keys: string[],
  label: string,
  partial = false,
): asserts input is Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError(label + '应为对象')
  const own = Object.entries(input)
  if (
    (!partial && own.length !== keys.length) ||
    own.some(([k, v]) => !keys.includes(k) || v === undefined)
  )
    throw new TypeError(label + '字段缺失或包含未知字段')
}

const frameKeys = ['width', 'height', 'scale', 'color']

export function createParameterFile(
  generatorId: string,
  parameters: unknown = {},
  seed = 0,
  frame: RenderOptions = {},
): ParameterFile {
  const plugin = catalog.get(generatorId)
  if (!plugin) throw new TypeError('未找到对应的生成器')
  if (!plugin.formats.includes('json')) throw new TypeError('该生成器不支持 JSON 参数文件')
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('种子应为 0 到 4294967295 之间的整数')
  let values
  try {
    values = resolveParameters(plugin.parameters, parameters)
  } catch {
    throw new TypeError('生成器参数名称、类型或取值范围无效')
  }
  fields(frame, frameKeys, '画幅', true)
  let options
  try {
    options = resolveRenderOptions(frame)
  } catch {
    throw new RangeError('画幅尺寸、缩放或颜色无效')
  }
  return {
    format: 'astralgraphics.parameters',
    version: 1,
    generatorId,
    generatorVersion: plugin.version,
    seed,
    parameters: values,
    frame: options,
  }
}

// Saved files must be self-contained even when a later plugin changes its defaults.
export function validateParameterFile(input: unknown): ParameterFile {
  fields(
    input,
    ['format', 'version', 'generatorId', 'generatorVersion', 'seed', 'parameters', 'frame'],
    '参数文件',
  )
  if (input.format !== 'astralgraphics.parameters' || input.version !== 1)
    throw new TypeError('不支持的参数文件格式或版本')
  if (typeof input.generatorId !== 'string' || typeof input.seed !== 'number')
    throw new TypeError('生成器 ID 或种子类型无效')
  fields(input.frame, frameKeys, '画幅')
  const file = createParameterFile(input.generatorId, input.parameters, input.seed, input.frame)
  if (file.generatorVersion !== input.generatorVersion) throw new TypeError('生成器版本不匹配')
  fields(input.parameters, Object.keys(file.parameters), '生成器参数')
  return file
}

function checkSize(text: string) {
  if (
    text.length > MAX_PARAMETER_BYTES ||
    new globalThis.TextEncoder().encode(text).length > MAX_PARAMETER_BYTES
  )
    throw new RangeError('参数文件不能超过 64 KiB')
}

export function parseParameters(text: string): ParameterFile {
  checkSize(text)
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch {
    throw new SyntaxError('无法解析 JSON，请检查文件内容')
  }
  return validateParameterFile(input)
}

export function serializeParameters(file: ParameterFile): string {
  const text = JSON.stringify(validateParameterFile(file), null, 2) + '\n'
  checkSize(text)
  return text
}
