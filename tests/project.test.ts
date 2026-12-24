import { expect, it } from 'vitest'
import { catalog } from '../packages/generators/src'
import {
  createParameterFile,
  MAX_LAYERS,
  MAX_PROJECT_BYTES,
  MAX_SCENE_BYTES,
  parseDocument,
  parseProject,
  serializeParameters,
  serializeProject,
  serializeScene,
  type Project,
} from '../packages/exporters/src'

function project(count = 1): Project {
  return {
    active: 'streams',
    plates: [...catalog.keys()].map((id) => ({
      id,
      scene: {
        index: count - 1,
        layers: Array.from({ length: count }, (_, i) => ({
          file: createParameterFile(id, {}, i),
          visible: i % 2 === 0,
          locked: i % 3 === 0,
        })),
      },
    })),
  }
}

it('22 幅图版各 16 个不同资源，选中层、可见性与锁定状态往返一致', () => {
  const state = project(MAX_LAYERS)
  const text = serializeProject(state)
  expect(JSON.parse(text).resources).toHaveLength(352)
  expect(parseDocument(text)).toEqual(state)
  expect(serializeProject(parseProject(text))).toBe(text)
})

it('图版身份独立于生成器。同一资源只存一份，回读后各层独立', () => {
  const state = project()
  const layer = state.plates[0]!.scene.layers[0]!
  state.plates[1]!.scene.layers.push({ ...layer, locked: false })
  const text = serializeProject(state)
  const saved = JSON.parse(text)
  expect(saved).toMatchObject({ format: 'astralgraphics.project', version: 1, active: 'streams' })
  expect(saved.resources).toHaveLength(22)
  expect(saved.plates[1].layers[1]).toEqual({ resource: 0, visible: true, locked: false })
  const { plates } = parseProject(text)
  expect(plates).toEqual(state.plates)
  plates[1]!.scene.layers[1]!.file.parameters.count = 50
  expect(plates[0]!.scene.layers[0]!.file.parameters.count).toBe(layer.file.parameters.count)
})

it('旧图版和单层参数迁入当前图版后可嵌入工程，沿用原文件限制', () => {
  const state = project(2)
  const { scene } = state.plates[0]!
  const plate = serializeScene(scene)
  const file = scene.layers[1]!.file
  const single = serializeParameters(file)
  expect(parseDocument(plate)).toEqual(scene)
  const migrated = parseDocument(single)
  expect(migrated).toEqual({ layers: [{ file, locked: false, visible: true }], index: 0 })
  if (!('layers' in migrated)) throw new Error('未迁入图版')
  state.plates[0]!.scene = migrated
  expect(parseProject(serializeProject(state))).toEqual(state)
  expect(() => parseProject(plate)).toThrow()
  expect(() => parseDocument(single.padEnd(65537))).toThrow(/64 KiB/)
  expect(() => parseDocument(plate.padEnd(MAX_SCENE_BYTES + 1))).toThrow(/1 MiB/)
})

it('拒绝未知版本、错误字段、图版缺失、重复身份和无效选区', () => {
  const valid = JSON.parse(serializeProject(project()))
  const [first, ...others] = valid.plates
  for (const invalid of [
    { version: 2 },
    { format: 'custom' },
    { active: 'missing' },
    { external: './file.svg' },
    { plates: others },
    { plates: [others[0], ...others] },
    { plates: [{ ...first, id: 'unknown' }, ...others] },
    { plates: [{ ...first, index: 1 }, ...others] },
    { plates: [{ ...first, extra: true }, ...others] },
    { plates: [{ ...first, layers: Array(17).fill(first.layers[0]) }, ...others] },
  ])
    expect(() => parseDocument(JSON.stringify({ ...valid, ...invalid }))).toThrow()
  expect(() => parseDocument('{')).toThrow(SyntaxError)
  expect(() => parseDocument('线'.repeat(Math.ceil(MAX_PROJECT_BYTES / 3)))).toThrow(/4 MiB/)
  expect(() => serializeProject(project(17))).toThrow()
  expect(() => serializeProject({ ...project(), plates: [] })).toThrow()
})

it('拒绝损坏、冗余、过多或缺失的资源、越界引用及跨层画幅不一致', () => {
  const valid = JSON.parse(serializeProject(project(2)))
  const [file, ...others] = valid.resources
  for (const resources of [
    [],
    Array(353).fill(file),
    [others[0], ...others],
    [...valid.resources, { ...file, seed: 123 }],
    [{ ...file, generatorVersion: 'future' }, ...others],
    [{ ...file, frame: { ...file.frame, width: 721 } }, ...others],
  ])
    expect(() => parseProject(JSON.stringify({ ...valid, resources }))).toThrow()
  const layers = valid.plates[0].layers
  const layer = layers[0]
  for (const invalid of [
    { resource: -1 },
    { resource: 0.5 },
    { resource: '0' },
    { resource: valid.resources.length },
    { visible: 1 },
    { locked: null },
    { hidden: false },
  ]) {
    layers[0] = { ...layer, ...invalid }
    expect(() => parseProject(JSON.stringify(valid))).toThrow()
  }
})
