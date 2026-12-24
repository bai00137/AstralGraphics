import { expect, it } from 'vitest'
import { Editor } from '../packages/editor/src'
import { parseScene, serializeScene } from '../packages/exporters/src'

function keyed() {
  const e = new Editor(['radial-array'])
  e.toggleKey('x')
  e.edit('x', 20)
  e.setEasing('x', 'smooth')
  e.seek(10)
  e.pasteKey(e.active.keys![0]!)
  return e
}
it('粘贴保留数值和插值，移动为单步撤销且不改动其他参数', () => {
  const e = keyed()
  expect(e.active.keys![1]).toEqual({ frame: 10, key: 'x', value: 20, easing: 'smooth' })
  e.toggleKey('y')
  const before = e.draft.scene
  e.moveKey('x', 10, 6)
  expect(e.frame).toBe(6)
  expect(e.active.keys?.map((k) => [k.frame, k.key])).toEqual([
    [0, 'x'],
    [6, 'x'],
    [10, 'y'],
  ])
  expect(parseScene(serializeScene(e.draft.scene))).toEqual(e.draft.scene)
  e.undo()
  expect(e.draft.scene).toBe(before)
  e.redo()
  expect(e.active.keys![1]!.frame).toBe(6)
})
it('碰撞、越界与无效粘贴不进入历史', () => {
  const e = keyed()
  const key = e.active.keys![0]!
  const count = e.draft.past.length
  expect(() => e.moveKey('x', 0, 10)).toThrow(/已有/)
  expect(() => e.moveKey('x', 0, 48)).toThrow(/越界/)
  expect(() => e.pasteKey(key)).toThrow(/已有/)
  e.seek(11)
  expect(() => e.pasteKey({ ...key, value: NaN })).toThrow()
  expect(e.draft.past.length).toBe(count)
})
it('锁定层及节点驱动参数拒绝移动和粘贴', () => {
  const e = keyed()
  const key = e.active.keys![0]!
  e.seek(12)
  function blocked() {
    const before = e.draft.scene
    e.moveKey('x', 10, 8)
    e.pasteKey(key)
    expect(e.draft.scene).toBe(before)
    expect(e.frame).toBe(12)
  }
  e.toggle(0, 'locked')
  blocked()
  e.undo()
  e.connect({ from: { layer: 0, key: 'y' }, to: { layer: 0, key: 'x' }, scale: 1, offset: 0 })
  blocked()
})
