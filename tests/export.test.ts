import { expect, it } from 'vitest'
import {
  createParameterFile,
  encodeExport,
  parseParameters,
  type ExportFormat,
} from '../packages/exporters/src'

it('正式入口根据回读后的种子、颜色、画幅与参数复现相同 SVG', async () => {
  const original = createParameterFile(
    'hud-lines',
    { bend: 14, count: 7, opacity: 37.5, jitter: 8 },
    0xffffffff,
    { width: 721, height: 433, color: '#884422', scale: 0.73 },
  )
  const json = await encodeExport(original, 'json')
  expect(json.type).toBe('application/json;charset=utf-8')
  const restored = parseParameters(await json.text())
  const svg = async (seed: number) => (await encodeExport({ ...restored, seed }, 'svg')).text()
  const first = await (await encodeExport(original, 'svg')).text()
  expect(await svg(restored.seed)).toEqual(first)
  expect(await svg(0)).not.toEqual(first)
  expect(first).toContain('stroke="#884422"')
  expect(first).toContain('opacity="0.375"')
  expect(first).toContain('viewBox="0 0 721 433"')
})

it('导出前校验生成器、版本、参数与格式', async () => {
  const file = createParameterFile('radial-array')
  for (const format of ['json', 'svg', 'png'] as const) {
    await expect(encodeExport({ ...file, generatorId: 'missing' }, format)).rejects.toThrow(
      /不支持/,
    )
    await expect(encodeExport({ ...file, generatorVersion: 'future' }, format)).rejects.toThrow(
      /版本/,
    )
    await expect(encodeExport({ ...file, parameters: {} }, format)).rejects.toThrow(/参数/)
  }
  await expect(encodeExport(file, 'jpg' as ExportFormat)).rejects.toThrow(/不支持/)
})
