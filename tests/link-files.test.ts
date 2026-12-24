import { expect, it, vi } from 'vitest'
import { catalog } from '../packages/generators/src'
import * as sceneApi from '../packages/exporters/src/scene'
import {
  createParameterFile,
  encodeAnimation,
  MAX_KEYS,
  MAX_LAYERS,
  MAX_LINKS,
  MAX_PROJECT_BYTES,
  MAX_SCENE_BYTES,
  parseDocument,
  parseProject,
  parseScene,
  renderSceneSvg,
  serializeScene,
  serializeProject,
  type Project,
  type Scene,
} from '../packages/exporters/src'

const frame = { width: 720, height: 720, scale: 1 }

function linked(timed = false): Scene {
  const file = createParameterFile('concentric-circles', { radius: 40 })
  const scene: Scene = {
    index: 1,
    layers: [
      { visible: false, locked: true, file },
      { visible: true, locked: false, file },
    ],
    links: [
      { from: { layer: 0, key: 'radius' }, to: { layer: 1, key: 'radius' }, scale: 2, offset: 5 },
    ],
  }
  if (timed) {
    scene.timeline = { fps: 24, frames: 3 }
    scene.layers[0]!.keys = [
      { frame: 0, key: 'radius', value: 50, easing: 'linear' },
      { frame: 2, key: 'radius', value: 100, easing: 'linear' },
    ]
  }
  return scene
}

function project(first: Scene, rest: Scene = { ...linked(), links: [] }): Project {
  return {
    active: 'waves',
    plates: [...catalog.keys()].map((id, i) => ({ id, scene: i === 0 ? first : rest })),
  }
}

it('含连接的静态与动画图版写版本 3，混合工程独立保存连接、时间轴和共用资源', () => {
  for (const scene of [linked(), linked(true)]) {
    const text = serializeScene(scene)
    expect(JSON.parse(text).version).toBe(3)
    expect(parseDocument(text)).toEqual(scene)
    const mixed = project(scene, { ...linked(!scene.timeline), links: undefined })
    const saved = serializeProject(mixed)
    expect(JSON.parse(saved).version).toBe(3)
    expect(JSON.parse(saved).resources).toHaveLength(1)
    expect(parseDocument(saved)).toEqual(mixed)
    expect(serializeProject(parseProject(saved))).toBe(saved)
  }
})

it('纯静态工程无需时间轴即可保存连接，降为版本 1 时拒绝读取', () => {
  const scene = linked()
  for (const text of [serializeScene(scene), serializeProject(project(scene))]) {
    const data = JSON.parse(text)
    expect(data.version).toBe(3)
    expect(text).not.toContain('"timeline"')
    expect(() => parseDocument(text)).not.toThrow()
    expect(() => parseDocument(JSON.stringify({ ...data, version: 1 }))).toThrow()
  }
})

it('清空连接后继续按有无时间轴使用版本 2 或 1，省略空连接表', () => {
  for (const timed of [true, false]) {
    const scene = { ...linked(timed), links: [] }
    for (const text of [serializeScene(scene), serializeProject(project(scene))]) {
      expect(JSON.parse(text).version).toBe(timed ? 2 : 1)
      expect(text).not.toContain('"links"')
      expect(() => parseDocument(text)).not.toThrow()
    }
  }
})

it('图版与工程拒绝版本错配、空连接、环路和无效引用', () => {
  const scene = linked(true)
  const plate = JSON.parse(serializeScene(scene))
  const saved = JSON.parse(serializeProject(project(scene)))
  for (const version of [1, 2, 4, '3']) {
    for (const value of [plate, saved])
      expect(() => parseDocument(JSON.stringify({ ...value, version }))).toThrow()
  }
  const link = scene.links![0]!
  for (const links of [
    undefined,
    [],
    null,
    [link, { ...link, from: link.to, to: link.from }],
    [{ ...link, to: { layer: 2, key: 'radius' } }],
  ]) {
    expect(() => parseScene(JSON.stringify({ ...plate, links }))).toThrow()
    saved.plates[0].links = links
    expect(() => parseProject(JSON.stringify(saved))).toThrow()
  }
  saved.plates[0].links = [link]
  saved.plates[1].links = []
  expect(() => parseProject(JSON.stringify(saved))).toThrow()
})

it('静态导出以隐藏源层的第零帧驱动可见层，JSON 仍保留原值', async () => {
  const scene = linked(true)
  const expected = {
    index: 0,
    layers: [
      { ...scene.layers[1]!, file: createParameterFile('concentric-circles', { radius: 105 }) },
    ],
  }
  expect(renderSceneSvg(scene, frame)).toBe(renderSceneSvg(expected, frame))
  const file = await sceneApi.encodeScene(scene, 'json', frame)
  expect(parseScene(await file.text())).toEqual(linked(true))
})

it('动画导出逐帧采样已冻结的连接，外部修改不会影响后续帧', async () => {
  const scene = linked(true)
  scene.timeline!.frames = 6
  scene.layers[0]!.keys![1]!.frame = 5
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) })
  const radii: number[] = []
  const encoder = vi.spyOn(sceneApi, 'encodeLayers').mockImplementation(async (files) => {
    expect(files).toHaveLength(1)
    radii.push(files[0]!.parameters.radius!)
    return new globalThis.Blob(['png'])
  })
  try {
    await encodeAnimation(scene, 'zip', frame, {
      onProgress: () => {
        scene.links![0]!.scale = 1
      },
    })
    expect(radii).toEqual([105, 125, 145, 165, 185, 205])
  } finally {
    vi.unstubAllGlobals()
    encoder.mockRestore()
  }
})

it('22 幅图版各 64 条连接、352 个资源、每层 96 个键在原容量内无损往返', () => {
  expect(MAX_LINKS).toBe(64)
  const keys = Array.from({ length: MAX_KEYS }, (_, i) => ({
    frame: 239 - i,
    key: 'glyphContrast',
    value: 11.11111111111111,
    easing: 'smooth' as const,
  }))
  const links = Array.from({ length: MAX_LINKS }, (_, i) => ({
    from: { layer: 0, key: 'radius' },
    to: { layer: Math.floor(i / 4), key: ['x', 'y', 'angle', 'opacity'][i % 4]! },
    scale: 1.234567891234567,
    offset: -0.123456789123456,
  }))
  const plates = [...catalog.keys()].map((id, i) => ({
    id,
    scene: {
      timeline: { fps: 60, frames: 240 },
      index: 0,
      links,
      layers: Array.from({ length: MAX_LAYERS }, (_, j) => ({
        file: createParameterFile('ascii', {}, i * MAX_LAYERS + j),
        visible: true,
        locked: false,
        keys,
      })),
    },
  }))
  const text = serializeProject({ active: 'waves', plates })
  const plate = serializeScene(plates[0]!.scene)
  expect(new globalThis.TextEncoder().encode(text).length).toBeLessThan(MAX_PROJECT_BYTES)
  expect(new globalThis.TextEncoder().encode(plate).length).toBeLessThan(MAX_SCENE_BYTES)
  expect(serializeProject(parseProject(text))).toBe(text)
  expect(serializeScene(parseScene(plate))).toBe(plate)
})

it('静态渲染始终取第零帧，无关连接不影响可见轨道', () => {
  const scene = linked(true)
  scene.layers[1]!.keys = [{ frame: 0, key: 'radius', value: 90, easing: 'linear' }]
  delete scene.links
  const plain = renderSceneSvg(scene, frame)
  scene.links = [{ from: { layer: 0, key: 'x' }, to: { layer: 0, key: 'y' }, scale: 1, offset: 0 }]
  expect(renderSceneSvg(scene, frame) === plain).toBe(true)
})
