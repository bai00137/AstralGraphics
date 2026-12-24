import { it, expect } from 'vitest'
import { Editor } from '../packages/editor/src'
import { createParameterFile, parseScene, serializeScene } from '../packages/exporters/src'

function atlas() {
  return new Editor(['radial-array', 'waves'])
}

it('游标按图版独立，拖动时间轴不修改历史和工程', () => {
  const e = atlas()
  expect(e.timeline).toEqual({ frames: 48, fps: 24 })
  const initial = e.project
  e.seek(17)
  e.browse(1)
  expect(e.frame).toBe(0)
  e.seek(23)
  e.browse(0)
  expect(e.frame).toBe(17)
  expect(e.project).toEqual(initial)
  expect(e.draft.past).toHaveLength(0)
  for (const frame of [-1, 48, 2.5, NaN]) expect(() => e.seek(frame)).toThrow(RangeError)
  expect(e.frame).toBe(17)
  e.restore(initial)
  expect(e.frame).toBe(0)
})

it('按当前帧采样添加关键帧，连续编辑合并，与静态参数互不干扰', () => {
  const e = atlas()
  e.toggleKey('x')
  e.seek(20)
  e.edit('x', 60, true)
  e.edit('x', 80, true)
  expect(e.active.keys).toHaveLength(2)
  expect(e.active.file.parameters.x).toBe(0)
  expect(e.sampled.layers[0]?.file.parameters.x).toBe(80)
  e.undo()
  expect(e.active.keys).toHaveLength(1)
  e.redo()
  e.seek(10)
  e.toggleKey('x')
  expect(e.active.keys?.find((k) => k.frame === 10)?.value).toBe(40)
  e.edit('x', 0)
  expect(e.sampled.layers[0]?.file.parameters.x).toBe(0)
  e.edit('y', 43)
  e.edit('color', '#440022')
  e.edit('seed', 13)
  expect(e.active.keys).toHaveLength(3)
  e.seek(20)
  expect(e.sampled.layers[0]?.file).toMatchObject({
    parameters: { x: 80, y: 43 },
    seed: 13,
    frame: { color: '#440022' },
  })
  expect(parseScene(serializeScene(e.draft.scene))).toEqual(e.draft.scene)
})

it('缓动可撤销，删除最后一个键将保留其值', () => {
  const e = atlas()
  e.toggleKey('angle')
  e.seek(24)
  e.edit('angle', 96)
  e.seek(0)
  e.setEasing('angle', 'hold')
  e.seek(12)
  expect(e.sampled.layers[0]?.file.parameters.angle).toBe(0)
  e.undo()
  expect(e.sampled.layers[0]?.file.parameters.angle).toBe(48)
  e.seek(0)
  e.toggleKey('angle')
  e.seek(24)
  e.toggleKey('angle')
  expect(e.active.keys).toBeUndefined()
  expect(e.active.file.parameters.angle).toBe(96)
  e.undo()
  expect(e.active.keys).toHaveLength(1)
})

it('任意层的键都阻止截断，复制、重排、删除与锁定不破坏轨道', () => {
  const e = atlas()
  e.setTimeline({ frames: 100, fps: 30 })
  e.seek(88)
  e.toggleKey('x')
  e.duplicate(0)
  e.edit('x', 95)
  expect(e.layers[0]?.keys?.[0]?.value).toBe(0)
  e.move(1, -1)
  expect(e.layers[0]?.keys?.[0]?.value).toBe(95)
  e.remove(1)
  e.toggle(0, 'locked')
  e.toggle(0, 'visible')
  const before = e.draft.scene
  e.toggleKey('x')
  e.setEasing('x', 'hold')
  e.edit('x', 88)
  expect(e.draft.scene).toBe(before)
  e.add()
  expect(e.timeline).toEqual({ frames: 100, fps: 30 })
  expect(() => e.setTimeline({ frames: 88, fps: 30 })).toThrow(/关键帧/)
  e.seek(99)
  e.setTimeline({ frames: 89, fps: 30 })
  expect(e.frame).toBe(88)
  e.undo()
  expect(e.timeline.frames).toBe(100)
})

it('撤销恢复原轨道，选用预设、更换生成器和重置时清理当前层的键', () => {
  const e = atlas()
  e.toggleKey('step')
  e.duplicate(0)
  for (const replace of [
    () => e.reset(),
    () => e.choose('waves'),
    () => e.apply(createParameterFile('radial-array', { count: 12 })),
  ]) {
    replace()
    expect(e.active.keys).toBeUndefined()
    expect(e.layers[0]?.keys).toHaveLength(1)
    e.undo()
    expect(e.active.keys).toHaveLength(1)
  }
})

it('拒绝越界数值、错误时间设置与键上限外的新增操作，不妨碍修改现有键', () => {
  const e = atlas()
  expect(() => e.toggleKey('seed')).toThrow()
  expect(() => e.toggleKey('unknown')).toThrow()
  for (const fps of [0, 1.5, 61, NaN]) expect(() => e.setTimeline({ fps, frames: 48 })).toThrow()
  for (const frames of [1, 1.5, 241, NaN])
    expect(() => e.setTimeline({ fps: 24, frames })).toThrow()
  e.setTimeline({ frames: 240, fps: 60 })
  for (let i = 0; i < 96; i++) {
    e.seek(i)
    e.toggleKey('angle')
  }
  const full = e.draft.scene
  e.seek(100)
  expect(() => e.edit('angle', 45)).toThrow(/96/)
  expect(() => e.toggleKey('x')).toThrow(/96/)
  expect(e.draft.scene).toBe(full)
  e.seek(0)
  expect(() => e.edit('angle', 181)).toThrow()
  expect(e.draft.scene).toBe(full)
  e.edit('angle', 78)
  expect(e.active.keys).toHaveLength(96)
  expect(e.sampled.layers[0]?.file.parameters.angle).toBe(78)
})

it('环形排列数量自动联动，独立步长键与自定义扇面不被数量覆盖', () => {
  const e = atlas()
  const current = () => e.sampled.layers[0]!.file.parameters
  e.toggleKey('count')
  e.seek(20)
  e.edit('count', 12)
  e.seek(10)
  expect(current()).toMatchObject({ count: 30, step: 12 })
  e.toggleKey('step')
  e.edit('step', 23)
  e.seek(20)
  expect(current()).toMatchObject({ count: 12, step: 23 })
  e.toggleKey('count')
  e.seek(0)
  e.toggleKey('count')
  e.edit('count', 24)
  expect(current()).toMatchObject({ count: 24, step: 23 })
  e.apply(createParameterFile('radial-array', { count: 16, step: 11 }))
  e.toggleKey('count')
  e.seek(20)
  e.edit('count', 50)
  expect(current()).toMatchObject({ count: 50, step: 11 })
  e.toggleKey('count')
  e.seek(0)
  e.toggleKey('count')
  expect(current()).toMatchObject({ count: 16, step: 11 })
})

it('环形数量有轨道时，手动恢复默认步长可解除联动并撤销', () => {
  const e = atlas()
  e.toggleKey('count')
  e.seek(20)
  e.edit('count', 12)
  expect(e.sampled.layers[0]?.file.parameters.step).toBe(30)
  e.edit('step', 7.5)
  expect(e.sampled.layers[0]?.file.parameters.step).toBe(7.5)
  e.undo()
  expect(e.sampled.layers[0]?.file.parameters.step).toBe(30)
})

it('移除唯一的显式等分步长键后，静态值跨帧、撤销重做和图版往返保持不变', () => {
  const e = atlas()
  e.toggleKey('count')
  e.seek(20)
  e.edit('count', 24)
  e.edit('step', 7.5)
  e.toggleKey('step')
  const step = () => e.sampled.layers[0]!.file.parameters.step
  expect(step()).toBe(7.5)
  expect(e.active.keys?.map((k) => k.key)).toEqual(['count', 'count'])
  e.undo()
  expect(e.active.keys).toHaveLength(3)
  e.redo()
  e.edit('radius', 180)
  e.draft.commit(parseScene(serializeScene(e.draft.scene)))
  for (const frame of [0, 10, 20]) {
    e.seek(frame)
    expect(step()).toBe(7.5)
  }
  e.reset()
  e.edit('count', 24)
  expect(step()).toBe(15)
})

it('静态修改数量保留扇面步长，即使中途恰好等分', () => {
  const e = atlas()
  e.apply(createParameterFile('radial-array', { count: 16, step: 11 }))
  e.toggleKey('radius')
  e.edit('count', 24)
  expect(e.active.file.parameters.step).toBe(11)
  e.edit('step', 12)
  e.edit('count', 30)
  e.edit('count', 40)
  expect(e.active.file.parameters.step).toBe(12)
})
