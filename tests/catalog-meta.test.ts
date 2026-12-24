import { expect, it } from 'vitest'
import { catalog } from '../packages/generators/src'
import { createParameterFile } from '../packages/exporters/src'
import { plates, presentation } from '../apps/web/src/book/catalog-meta'

it('每个注册生成器恰有一幅图版，全部预设均可生成摘要', () => {
  expect(plates.map((p) => p.id).sort()).toEqual([...catalog.keys()].sort())
  for (const [id, plugin] of catalog) {
    const meta = presentation(id)
    for (const field of [meta.en, meta.note, meta.category, meta.countLabel, meta.entrance])
      expect(field.trim(), id).not.toBe('')
    for (const input of Object.values(plugin.presets)) {
      const file = createParameterFile(id, input, 1024)
      const summary = meta.presetSummary(file.parameters)
      expect(summary, id).toMatch(/^\d/)
      expect(summary, id).not.toMatch(/undefined|NaN/)
    }
  }
})

it('点阵摘要保留渐变百分比', () => {
  const file = createParameterFile('dot-matrix', { count: 12, gradient: 35 }, 1024)
  expect(presentation('dot-matrix').presetSummary(file.parameters)).toBe('12 × 12 · 35%')
})
