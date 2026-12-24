import { describe, expect, it } from 'vitest'
import { createCatalog } from '../packages/generators/src'
const item = { id: 'sample', name: '测试', formats: ['svg'] } as const
describe('生成器目录', () => {
  it('按稳定 ID 查询导出能力', () =>
    expect(createCatalog([item]).get(item.id)?.formats).toEqual(['svg']))
  it('拒绝重复 ID', () => expect(() => createCatalog([item, item])).toThrow(/Duplicate/))
  it('拒绝空 ID', () => expect(() => createCatalog([{ ...item, id: '' }])).toThrow(/Invalid/))
})
