import { it, expect } from 'vitest'
import { Editor } from '../packages/editor/src'
import {
  createParameterFile,
  MAX_LAYERS,
  parseScene,
  serializeParameters,
  serializeScene,
} from '../packages/exporters/src'

function atlas() {
  return new Editor([
    'radial-array',
    'concentric-circles',
    'circular-scale',
    'dot-matrix',
    'hud-lines',
  ])
}

it('环形数量联动、连续编辑一次撤销，跨图版保留各自历史', () => {
  const b = atlas()
  b.edit('count', 49)
  expect(b.active.file.parameters.step).toBeCloseTo(360 / 49)
  for (const n of [221, 213, 208]) b.edit('radius', n, true)
  b.endEdit()
  b.browse(1)
  b.choose('radial-array')
  b.edit('radius', 180)
  b.browse(0)
  expect(b.active.file.parameters.radius).toBe(208)
  b.undo()
  expect(b.active.file.parameters).toMatchObject({ radius: 240, count: 49 })
  b.redo()
  expect(b.active.file.parameters.radius).toBe(208)
  b.browse(1)
  expect(b.active.file.parameters.radius).toBe(180)
  b.undo()
  b.undo()
  expect(b.active.file.generatorId).toBe('concentric-circles')
  b.browse(-1)
  expect(b.active.file.generatorId).toBe('hud-lines')
  b.browse(5)
  expect(b.plate).toBe(0)
})

it('复制后编辑独立，图层增删、重排与选区可撤销', () => {
  const b = atlas()
  b.duplicate(0)
  b.edit('color', '#114433')
  b.edit('seed', 0)
  b.move(1, -1)
  expect(b.index).toBe(0)
  expect(b.layers[0]?.file.frame.color).toBe('#114433')
  expect(b.layers[1]?.file.frame.color).toBe('#3a5bc2')
  b.toggle(0, 'locked')
  const saved = serializeScene(b.draft.scene)
  b.edit('seed', 1)
  b.choose('dot-matrix')
  b.reset()
  b.remove(0)
  b.move(0, 1)
  expect(serializeScene(b.draft.scene)).toBe(saved)
  b.select(1)
  b.remove(1)
  expect(b.index).toBe(0)
  b.undo()
  expect(b.index).toBe(1)
  b.toggle(1, 'visible')
  b.redo()
  expect(b.active.visible).toBe(false)
  expect(parseScene(serializeScene(b.draft.scene))).toEqual(b.draft.scene)
})

it('恢复图层、自定义画幅和预设，不带入其他图版或损坏上一步', () => {
  const b = atlas()
  const input = createParameterFile('dot-matrix', { count: 10 }, 42, {
    width: 721,
    height: 433,
    scale: 0.73,
  })
  b.draft.commit(parseScene(serializeParameters(input)))
  b.add()
  b.choose('hud-lines')
  b.reset()
  b.move(1, -1)
  expect(b.layers[0]?.file.frame).toEqual(input.frame)
  b.browse(2)
  expect(b.layers).toHaveLength(1)
  b.browse(0)
  expect(b.active.file.generatorId).toBe('hud-lines')
  b.undo()
  expect(b.index).toBe(1)
  expect(b.layers[0]?.file).toEqual(input)
})

it('至少保留一层，超过图层上限或拒绝非法参数时不破坏草稿', () => {
  const b = atlas()
  b.remove(0)
  expect(b.layers).toHaveLength(1)
  expect(() => b.edit('radius', -1)).toThrow()
  expect(b.draft.past).toHaveLength(0)
  while (b.layers.length < MAX_LAYERS) b.add()
  expect(b.add()).toBe(false)
  expect(b.layers).toHaveLength(MAX_LAYERS)
})

it('工程按图版身份恢复选区和所有图层，不依赖当前生成器与清单顺序', () => {
  const b = atlas()
  b.choose('dot-matrix')
  b.add()
  b.toggle(0, 'visible')
  b.toggle(1, 'locked')
  b.browse(2)
  b.edit('seed', 92)
  const saved = b.project
  b.edit('seed', 123)
  b.browse(0)
  b.restore({ ...saved, plates: [...saved.plates].reverse() })
  expect(b.project).toEqual(saved)
  expect(b.plate).toBe(2)
  expect(b.active.file.seed).toBe(92)
  expect(b.draft.past).toHaveLength(0)
  b.browse(0)
  expect(b.index).toBe(1)
  expect(b.layers[0]?.visible).toBe(false)
  expect(b.active.locked).toBe(true)
  expect(b.active.file.generatorId).toBe('dot-matrix')
  expect(b.draft.past).toHaveLength(0)
  expect(b.draft.future).toHaveLength(0)
})

it('载入不匹配的图录时不破坏当前编辑和历史', () => {
  const b = atlas()
  b.edit('seed', 9)
  const original = b.project
  expect(() => b.restore({ ...original, active: 'unknown' })).toThrow(/工程/)
  expect(() => b.restore({ ...original, plates: original.plates.slice(1) })).toThrow(/工程/)
  expect(b.project).toEqual(original)
  b.undo()
  expect(b.active.file.seed).toBe(1024)
})
