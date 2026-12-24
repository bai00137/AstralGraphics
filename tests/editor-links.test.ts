import { expect, it } from 'vitest'
import { Editor } from '../packages/editor/src'
import { createParameterFile } from '../packages/exporters/src'

function atlas() {
  const e = new Editor(['radial-array', 'waves'])
  e.edit('x', 24)
  e.add()
  return e
}

function link(source = 0, target = 1, key = 'x') {
  return { from: { layer: source, key }, to: { layer: target, key }, scale: 1, offset: 0 }
}

it('静态图版实时采样连接，修改、断开、撤销、重做仅作用于当前图版', () => {
  const e = atlas()
  e.connect(link())
  const x = () => e.sampled.layers[1]!.file.parameters.x
  expect(x()).toBe(24)
  expect(e.active.file.parameters.x).toBe(0)
  e.updateLink(0, { ...link(), scale: 2, offset: -8 })
  expect(x()).toBe(40)
  e.browse(1)
  expect(e.links).toEqual([])
  e.browse(0)
  e.disconnect(0)
  expect(e.draft.scene.links).toBeUndefined()
  expect(x()).toBe(0)
  e.undo()
  expect(x()).toBe(40)
  e.undo()
  expect(x()).toBe(24)
  e.undo()
  expect(e.links).toEqual([])
  e.redo()
  expect(e.links).toEqual([link()])
})

it('拒绝无效索引、重复输入与成环更新，锁定保护旧目标和新目标，不污染历史', () => {
  const e = atlas()
  e.add()
  e.connect(link())
  e.connect(link(1, 2))
  e.toggle(1, 'locked')
  const scene = e.draft.scene
  const count = e.draft.past.length
  expect(() => e.disconnect(0)).toThrow(/锁定/)
  expect(() => e.updateLink(0, link(0, 2, 'y'))).toThrow(/锁定/)
  expect(() => e.updateLink(1, link(0, 1, 'y'))).toThrow(/锁定/)
  expect(() => e.connect(link(0, 1, 'y'))).toThrow(/锁定/)
  expect(() => e.updateLink(3, link())).toThrow(/连接/)
  expect(() => e.disconnect(-1)).toThrow(/连接/)
  expect(() => e.connect(link(0, 2))).toThrow()
  expect(() => e.connect(link(2, 0))).toThrow()
  expect(() => e.updateLink(1, link(1, 0))).toThrow()
  expect(e.draft.scene).toBe(scene)
  expect(e.draft.past).toHaveLength(count)
})

it('受驱动的数值、颜色和关键帧只读，断开后恢复原动画和底色', () => {
  const e = atlas()
  e.edit('color', '#440022')
  e.toggleKey('x')
  e.seek(20)
  e.edit('x', 80)
  e.connect(link())
  e.connect(link(0, 1, 'color'))
  expect(e.isDriven('x')).toBe(true)
  expect(e.isDriven('x', 0)).toBe(false)
  const scene = e.draft.scene
  e.edit('x', 34)
  e.edit('color', '#000000')
  e.setEasing('x', 'hold')
  e.toggleKey('x')
  expect(e.draft.scene).toBe(scene)
  e.select(0)
  e.edit('color', '#112233')
  e.toggleKey('x')
  e.seek(0)
  e.edit('x', 0)
  e.seek(10)
  expect(e.sampled.layers[1]!.file).toMatchObject({
    parameters: { x: 12 },
    frame: { color: '#112233' },
  })
  e.disconnect(1)
  e.disconnect(0)
  expect(e.sampled.layers[1]!.file).toMatchObject({
    parameters: { x: 40 },
    frame: { color: '#440022' },
  })
})

it('重排跟随图层，复制不增加连接，删除清理关联连接并重编号', () => {
  const e = atlas()
  e.connect(link())
  e.duplicate(1)
  expect(e.links).toEqual([link()])
  expect(e.isDriven('x')).toBe(false)
  e.connect(link(1, 2))
  e.move(0, 2)
  expect(e.links).toEqual([link(2, 0), link(0, 1)])
  expect(e.sampled.layers[1]!.file.parameters.x).toBe(24)
  e.remove(1)
  expect(e.links).toEqual([link(1, 0)])
  e.undo()
  e.remove(0)
  expect(e.links).toEqual([])
  e.undo()
  e.undo()
  expect(e.links).toEqual([link(), link(1, 2)])
})

it('重置和同类预设保留连接，跨生成器替换同时移除输入和输出', () => {
  const e = atlas()
  e.add()
  e.select(1)
  e.connect(link())
  e.connect(link(1, 2))
  e.reset()
  e.apply(createParameterFile('radial-array', { x: 42 }))
  expect(e.sampled.layers[2]!.file.parameters.x).toBe(24)
  for (const change of [() => e.choose('waves'), () => e.apply(createParameterFile('waves'))]) {
    change()
    expect(e.links).toEqual([])
    e.undo()
    expect(e.links).toEqual([link(), link(1, 2)])
  }
})

it('步长受驱动时，编辑数量和移除数量末键均不覆盖步长底值', () => {
  const e = atlas()
  e.edit('step', 17)
  e.connect(link(0, 1, 'step'))
  e.edit('count', 12)
  expect(e.active.file.parameters.step).toBe(17)
  e.toggleKey('count')
  e.edit('count', 24)
  e.toggleKey('count')
  expect(e.active.file.parameters).toMatchObject({ count: 24, step: 17 })
  e.disconnect(0)
  expect(e.sampled.layers[1]!.file.parameters.step).toBe(17)
})

it('数量受驱动时，显式设回基础等分步长可解除自动联动', () => {
  const e = atlas()
  e.select(0)
  e.edit('count', 12)
  e.select(1)
  e.connect(link(0, 1, 'count'))
  expect(e.sampled.layers[1]!.file.parameters.step).toBe(30)
  e.edit('step', 7.5)
  expect(e.sampled.layers[1]!.file.parameters.step).toBe(7.5)
  e.undo()
  expect(e.sampled.layers[1]!.file.parameters.step).toBe(30)
})

it('节点预检与提交共享校验，预检不改变历史或连接', () => {
  const e = atlas()
  const before = e.draft.scene
  const history = e.draft.past.length
  const preview = e.previewLink(link())
  expect(e.draft.past).toHaveLength(history)
  expect(e.draft.scene).toBe(before)
  e.connect(link())
  expect(e.links).toEqual(preview)
  const changed = e.previewLink(link(0, 1, 'y'), 0)
  expect(e.links).toEqual([link()])
  e.updateLink(0, link(0, 1, 'y'))
  expect(e.links).toEqual(changed)
  expect(() => e.previewLink(link(1, 0, 'y'))).toThrow(/循环/)
  e.toggle(1, 'locked')
  expect(() => e.previewLink(link(1, 0), 0)).toThrow(/锁定/)
  expect(() => e.previewLink(link())).toThrow(/锁定/)
})
