import { afterEach, expect, it, vi } from 'vitest'
import { createParameterFile } from '../packages/exporters/src'
import {
  parsePreset,
  serializePreset,
  restorePresets,
  uniqueName,
  presetName,
} from '../apps/web/src/book/preset-library'
import { readPreset } from '../apps/web/src/book/document-files'

const file = createParameterFile('streams', {}, 42, { width: 820, height: 560, color: '#fe4411' })
const preset = { name: '流光', favorite: true, file }
const text = serializePreset(preset)
afterEach(() => {
  vi.unstubAllGlobals()
})

it('旧参数与具名收藏均可回读，坏条目不影响其他预设', () => {
  const list = restorePresets([null, file, preset, { file: {} }, preset])
  expect(list).toHaveLength(3)
  expect(list[0]).toMatchObject({ file, favorite: false })
  expect(list[1]).toEqual(preset)
  expect(list[2]?.name).toBe('流光 · 2')
  expect(restorePresets(list)).toEqual(list)
})
it('重名时保留长度限制并避免切开代理对', () => {
  const name = '星'.repeat(35) + '🌙星星星'
  const next = uniqueName(name, [{ ...preset, name }])
  expect(next).toBe('星'.repeat(35) + ' · 2')
  for (const value of [' ', 'a\nb', null, 'a'.repeat(41)]) expect(() => presetName(value)).toThrow()
})
it('单预设往返保留参数、画幅和命名，收藏仅存于本机', () => {
  expect(parsePreset(text)).toEqual({ ...preset, favorite: false })
  expect(JSON.parse(text)).not.toHaveProperty('favorite')
})
it('拒绝新版本、未知字段、损坏参数和超限内容', () => {
  const value = JSON.parse(text)
  for (const patch of [
    { version: 2 },
    { format: 'astralgraphics.parameters' },
    { favorite: false },
    { file: { ...file, seed: -1 } },
    { name: 1 },
  ])
    expect(() => parsePreset(JSON.stringify({ ...value, ...patch }))).toThrow()
  expect(() => parsePreset('{')).toThrow()
  expect(() => parsePreset('星'.repeat(23000))).toThrow(/64 KiB/)
})
it('浏览器限制文件后缀、长度和编码', async () => {
  await expect(readPreset(new File([text], '预设.AGPRESET'))).resolves.toEqual(parsePreset(text))
  for (const sample of [
    new File([text], '图.json'),
    new File([new Uint8Array([255])], '图.agpreset'),
    new File([text.padEnd(65537)], '图.agpreset'),
  ])
    await expect(readPreset(sample)).rejects.toThrow()
})
it('原生选择和取消预设不复用工程打开流程', async () => {
  const invoke = vi.fn().mockResolvedValueOnce(text).mockResolvedValueOnce(null)
  vi.stubGlobal('window', { __TAURI__: { core: { invoke } } })
  await expect(readPreset()).resolves.toEqual(parsePreset(text))
  expect(invoke).toHaveBeenCalledWith('open_preset')
  await expect(readPreset()).resolves.toBeNull()
})
