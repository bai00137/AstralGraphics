import { expect, it, vi } from 'vitest'
import { catalog } from '../packages/generators/src'
import { createParameterFile } from '../packages/exporters/src'
import { presetPreview } from '../apps/web/src/book/preset-preview'

it('缩略图按画面内容复用，切换颜色、参数或种子重新生成', () => {
  const file = createParameterFile('dot-matrix', {}, 42)
  const run = vi.spyOn(catalog.get(file.generatorId)!, 'run')
  try {
    const first = presetPreview(file, '#aa1111')
    expect(presetPreview(structuredClone(file), '#aa1111')).toBe(first)
    expect(run).toHaveBeenCalledTimes(1)
    expect(presetPreview(file, '#11aa11')).not.toBe(first)
    presetPreview({ ...file, seed: 100 }, '#aa1111')
    const params = Object.values(catalog.get(file.generatorId)!.presets).find((p) =>
      Object.entries(p).some(([k, n]) => file.parameters[k] !== n),
    )!
    expect(presetPreview(createParameterFile('dot-matrix', params, 42), '#aa1111')).not.toBe(first)
    expect(run).toHaveBeenCalledTimes(4)
    for (let i = 0; i < 33; i++) presetPreview({ ...file, seed: i }, '#aa1111')
    expect(presetPreview(file, '#aa1111')).toBe(first)
    expect(run).toHaveBeenCalledTimes(38)
  } finally {
    run.mockRestore()
  }
})
