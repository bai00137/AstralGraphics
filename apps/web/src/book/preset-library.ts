import { MAX_PARAMETER_BYTES, validateParameterFile, type ParameterFile } from '@astral/exporters'
import { catalog } from '@astral/generators'

export interface PersonalPreset {
  name: string
  file: ParameterFile
  favorite: boolean
}

export function presetName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 40 || /\p{Cc}/u.test(name))
    throw new Error('请输入 1 至 40 字的预设名称')
  return name
}

export function uniqueName(value: string, presets: PersonalPreset[]) {
  const used = new Set(presets.map((p) => p.name))
  const name = presetName(value)
  let result = name
  for (let i = 2; used.has(result); i++) {
    const suffix = ' · ' + i
    result =
      name
        .slice(0, 40 - suffix.length)
        .replace(/[\ud800-\udbff]$/, '')
        .trimEnd() + suffix
  }
  return result
}

export function restorePresets(values: unknown[]): PersonalPreset[] {
  const result: PersonalPreset[] = []
  for (const input of values) {
    try {
      const saved =
        input && typeof input === 'object' && 'file' in input ? (input as PersonalPreset) : null
      const file = validateParameterFile(saved ? saved.file : input)
      const label = saved
        ? saved.name
        : catalog.get(file.generatorId)!.name + ' · ' + (result.length + 1)
      result.push({ file, name: uniqueName(label, result), favorite: saved?.favorite === true })
    } catch {
      // Skip individual damaged entries without discarding usable presets.
    }
  }
  return result
}

const format = 'astralgraphics.preset'
function checkSize(text: string) {
  if (
    text.length > MAX_PARAMETER_BYTES ||
    new globalThis.TextEncoder().encode(text).length > MAX_PARAMETER_BYTES
  )
    throw new RangeError('预设文件不能超过 64 KiB')
}
export function serializePreset(preset: PersonalPreset) {
  const text =
    JSON.stringify(
      {
        format,
        version: 1,
        name: presetName(preset.name),
        file: validateParameterFile(preset.file),
      },
      null,
      2,
    ) + '\n'
  checkSize(text)
  return text
}
export function parsePreset(text: string): PersonalPreset {
  checkSize(text)
  let input
  try {
    input = JSON.parse(text)
  } catch {
    throw new Error('无法解析预设文件')
  }
  if (!input || input.format !== format || input.version !== 1 || Object.keys(input).length !== 4)
    throw new Error('不支持的预设格式或版本')
  return { name: presetName(input.name), file: validateParameterFile(input.file), favorite: false }
}
