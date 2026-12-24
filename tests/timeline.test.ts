import { expect, it } from 'vitest'
import { options } from '../apps/web/src/book/field-meta'
import { catalog } from '../packages/generators/src'
import {
  isDiscrete,
  createParameterFile,
  DEFAULT_TIMELINE,
  MAX_KEYS,
  MAX_LAYERS,
  MAX_PROJECT_BYTES,
  parseScene,
  parseProject,
  serializeProject,
  serializeScene,
  sampleScene,
  type Keyframe,
  type Scene,
} from '../packages/exporters/src'

function key(
  frame: number,
  key: string,
  value: number,
  easing: Keyframe['easing'] = 'linear',
): Keyframe {
  return { frame, key, value, easing }
}
function example(keys: Keyframe[]): Scene {
  return {
    timeline: { fps: 24, frames: 12 },
    layers: [
      { file: createParameterFile('basic-shapes', {}, 42), locked: true, visible: true, keys },
    ],
    index: 0,
  }
}
it('按参数独立采样。两端保持，缓动由左侧键控制，整数四舍五入，枚举只在键上切换', () => {
  const scene = example([
    key(10, 'radius', 220),
    key(2, 'radius', 60, 'smooth'),
    key(2, 'count', 2),
    key(10, 'count', 4),
    key(2, 'shapeType', 1),
    key(10, 'shapeType', 5),
    key(0, 'angle', -120, 'hold'),
    key(8, 'angle', 10),
    key(6, 'x', 31),
  ])
  const original = serializeScene(scene)
  function at(frame: number) {
    const snapshot = sampleScene(scene, frame)
    expect(snapshot.timeline).toBeUndefined()
    expect(snapshot.layers[0]!.keys).toBeUndefined()
    expect(snapshot.layers[0]!.file.seed).toBe(42)
    return snapshot.layers[0]!.file.parameters
  }
  expect(at(0)).toMatchObject({ radius: 60, count: 2, shapeType: 1, angle: -120, x: 31 })
  expect(at(4)).toMatchObject({ radius: 85, count: 3, shapeType: 1, angle: -120 })
  expect(at(9)).toMatchObject({ angle: 10, shapeType: 1 })
  expect(at(10)).toMatchObject({ radius: 220, shapeType: 5 })
  expect(at(11)).toMatchObject({ radius: 220, count: 4, x: 31 })
  expect(serializeScene(scene)).toEqual(original)
  for (const frame of [-1, 12, 0.5, Infinity, NaN])
    expect(() => sampleScene(scene, frame)).toThrow()
})

it('图版与工程独立保存动画，资源按原参数去重，静态文件沿用版本 1', () => {
  const first = example([key(0, 'angle', 0), key(10, 'angle', 120)])
  const second = example([key(0, 'angle', 180), key(10, 'angle', -120)])
  const file = first.layers[0]!.file
  const still = { layers: [{ file, visible: true, locked: false }], index: 0 }
  const text = serializeScene(first)
  expect(JSON.parse(text).version).toBe(2)
  expect(parseScene(text)).toEqual(first)
  expect(JSON.parse(serializeScene(still)).version).toBe(1)
  const project = {
    active: 'waves',
    plates: [...catalog.keys()].map((id, i) => ({
      id,
      scene: i === 0 ? first : i === 1 ? second : still,
    })),
  }
  const saved = serializeProject(project)
  expect(JSON.parse(saved).resources).toHaveLength(1)
  expect(JSON.parse(saved).version).toBe(2)
  const restored = parseProject(saved)
  expect(restored).toEqual(project)
  expect(sampleScene(restored.plates[0]!.scene, 5).layers[0]!.file.parameters.angle).toBe(60)
  expect(sampleScene(restored.plates[1]!.scene, 5).layers[0]!.file.parameters.angle).toBe(30)
  expect(() => parseProject(JSON.stringify({ ...JSON.parse(saved), version: 1 }))).toThrow()
  expect(() => parseScene(JSON.stringify({ ...JSON.parse(text), version: 1 }))).toThrow()
})

it('拒绝损坏的时基、越界数值、重复帧、未知参数及无时间轴的键', () => {
  const k = key(0, 'angle', 0)
  const scene = example([k])
  for (const timeline of [
    undefined,
    null,
    { fps: 24, frames: 10, extra: 1 },
    ...[0, 61, 1.5, '24', NaN].map((fps) => ({ fps, frames: 10 })),
    ...[1, 241, 1.5, '24', NaN].map((frames) => ({ fps: 24, frames })),
  ]) {
    expect(() =>
      parseScene(JSON.stringify({ ...JSON.parse(serializeScene(scene)), timeline })),
    ).toThrow()
  }
  for (const keys of [
    [k, k],
    null,
    {},
    [key(0, 'count', 2.5)],
    [key(0, 'seed', 20)],
    [key(0, 'constructor', 2)],
    [{ ...k, frame: 12 }],
    [{ ...k, frame: -1 }],
    [{ ...k, frame: 1.1 }],
    [{ ...k, extra: true }],
    [{ ...k, value: 181 }],
    [{ ...k, value: '1' }],
    [{ ...k, easing: 'unknown' }],
  ]) {
    const saved = JSON.parse(serializeScene(scene))
    saved.layers[0].keys = keys
    expect(() => parseScene(JSON.stringify(saved))).toThrow()
  }
  expect(() => serializeScene({ ...scene, timeline: undefined })).toThrow()
  const crowded = example(Array.from({ length: MAX_KEYS + 1 }, (_, i) => key(i, 'x', 5)))
  crowded.timeline = { fps: 1, frames: 240 }
  expect(() => serializeScene(crowded)).toThrow()
})

it('满载 22 幅图版、352 个独立资源和每层 96 个键可在工程上限内往返', () => {
  expect(DEFAULT_TIMELINE).toEqual({ fps: 24, frames: 48 })
  expect(MAX_KEYS).toBe(96)
  const keys = Array.from({ length: MAX_KEYS }, (_, i) =>
    key(239 - i, 'glyphContrast', 11.11111111111111, 'smooth'),
  )
  const plates = [...catalog.keys()].map((id, i) => ({
    id,
    scene: {
      timeline: { fps: 60, frames: 240 },
      index: 0,
      layers: Array.from({ length: MAX_LAYERS }, (_, j) => ({
        file: createParameterFile('ascii', {}, i * MAX_LAYERS + j),
        visible: true,
        locked: false,
        keys,
      })),
    },
  }))
  const text = serializeProject({ active: 'waves', plates })
  expect(new globalThis.TextEncoder().encode(text).length).toBeLessThan(MAX_PROJECT_BYTES)
  expect(serializeProject(parseProject(text))).toBe(text)
})

it('环形等分跟随数量，自定义步长和步长轨道优先', () => {
  const keys = [key(0, 'count', 10), key(10, 'count', 20)]
  const scene = example(keys)
  const layer = scene.layers[0]!
  layer.file = createParameterFile('radial-array')
  const at = () => sampleScene(scene, 5).layers[0]!.file.parameters
  expect(at()).toMatchObject({ count: 15, step: 24 })
  layer.file = createParameterFile('radial-array', { step: 7 })
  expect(at().step).toBe(7)
  layer.file = createParameterFile('radial-array')
  keys.push(key(6, 'step', 12))
  expect(at().step).toBe(12)
})

it('固定步长仅影响标记的图层，带连接的工程和图版往返保留相同底值的两种含义', () => {
  const file = createParameterFile('radial-array')
  const base = { file, visible: true, locked: false }
  const scene: Scene = {
    index: 0,
    layers: [{ ...base, fixedStep: true }, base],
    links: [0, 1].map((layer) => ({
      from: { layer, key: 'radius' },
      to: { layer, key: 'count' },
      scale: 0.1,
      offset: 0,
    })),
  }
  const text = serializeScene(scene)
  const saved = JSON.parse(text)
  expect(saved.version).toBe(4)
  const project = {
    active: 'radial-array',
    plates: [...catalog.keys()].map((id) => ({
      id,
      scene: id === 'radial-array' ? scene : { index: 0, layers: [base] },
    })),
  }
  const data = serializeProject(project)
  const parsed = JSON.parse(data)
  expect(parsed.version).toBe(4)
  expect(parsed.resources).toHaveLength(1)
  const restored = parseProject(data)
  expect(serializeProject(restored)).toBe(data)
  for (const copy of [
    parseScene(text),
    restored.plates.find((p) => p.id === 'radial-array')!.scene,
  ]) {
    expect(sampleScene(copy, 0).layers.map((l) => l.file.parameters.step)).toEqual([7.5, 15])
  }
  expect(() => parseScene(JSON.stringify({ ...saved, version: 3 }))).toThrow()
  expect(() => parseProject(JSON.stringify({ ...parsed, version: 3 }))).toThrow()
  for (const invalid of [false, 1, null, undefined]) {
    saved.layers[0].fixedStep = invalid
    expect(() => parseScene(JSON.stringify(saved))).toThrow()
  }
  saved.layers[0].fixedStep = true
  saved.layers[0].file = createParameterFile('waves')
  expect(() => parseScene(JSON.stringify(saved))).toThrow()
  parsed.plates.find((p: { id: string }) => p.id === 'radial-array').layers[0].fixedStep = undefined
  expect(() => parseProject(JSON.stringify(parsed))).toThrow()
})

it('时间轴与关键帧只接受自身字段，原型属性不能替代缺失项', () => {
  const scene = example([key(0, 'angle', 15)])
  scene.timeline = Object.assign(Object.create({ fps: 24 }), { frames: 12, extra: true })
  expect(() => serializeScene(scene)).toThrow()
  scene.timeline = { fps: 24, frames: 12 }
  scene.layers[0]!.keys = [
    Object.assign(Object.create({ key: 'angle' }), {
      frame: 0,
      value: 15,
      easing: 'linear',
      extra: true,
    }),
  ]
  expect(() => serializeScene(scene)).toThrow()
})

it('界面选项和时间轴对所有生成器使用相同的离散参数', () => {
  const seen = new Set<string>()
  for (const [id, generator] of catalog) {
    for (const [name, rule] of Object.entries(generator.parameters)) {
      expect(isDiscrete(name)).toBe(Object.hasOwn(options, name))
      if (!isDiscrete(name)) continue
      seen.add(name)
      expect(options[name]).toHaveLength(rule.max - rule.min + 1)
      const scene = example([key(0, name, rule.min), key(10, name, rule.max)])
      scene.layers[0]!.file = createParameterFile(id)
      expect(sampleScene(scene, 9).layers[0]!.file.parameters[name]).toBe(rule.min)
      expect(sampleScene(scene, 10).layers[0]!.file.parameters[name]).toBe(rule.max)
    }
  }
  expect(seen).toEqual(new Set(Object.keys(options)))
})
