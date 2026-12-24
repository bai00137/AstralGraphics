import { expect, it } from 'vitest'
import {
  hasAnimatedOutput,
  MAX_LINKS,
  portType,
  sampleScene,
  validateLinks,
  createParameterFile,
  type Link,
  type Layer,
  type Scene,
} from '../packages/exporters/src'

function layer(id = 'basic-shapes', parameters = {}): Layer {
  return { file: createParameterFile(id, parameters), visible: true, locked: false }
}
function edge(i: number, source: string, j: number, target: string, scale = 1, offset = 0): Link {
  return { from: { layer: i, key: source }, to: { layer: j, key: target }, scale, offset }
}

it('以端口为单位拓扑排序，关键帧之后变换、限幅和取整，再向多路输出', () => {
  const source = layer()
  source.visible = false
  source.keys = [
    { frame: 0, key: 'angle', value: 20, easing: 'linear' },
    { frame: 4, key: 'angle', value: 30, easing: 'linear' },
  ]
  const target = layer()
  target.locked = true
  target.keys = [{ frame: 0, key: 'count', value: 3, easing: 'hold' }]
  const links = [
    edge(1, 'count', 0, 'x', -2, 1),
    edge(1, 'count', 1, 'radius', 100, 10000),
    edge(1, 'count', 1, 'y', -100, -10000),
    edge(0, 'angle', 1, 'count', 0.5, 1),
  ]
  const scene: Scene = {
    index: 0,
    layers: [source, target],
    timeline: { fps: 24, frames: 10 },
    links,
  }
  const saved = structuredClone(scene)
  expect(validateLinks(links, scene.layers)).toEqual(links)
  const still = sampleScene(scene, 2)
  expect(still.layers[0]!.file.parameters.x).toBe(-27)
  expect(still.layers[1]!.file.parameters).toMatchObject({ count: 14, radius: 320, y: -320 })
  expect(still.layers[1]!.keys).toBeUndefined()
  expect(still.links).toBeUndefined()
  expect(still.timeline).toBeUndefined()
  expect(sampleScene(scene, 0).layers[0]!.file.parameters.x).toBe(-21)
  expect(scene).toEqual(saved)
  expect(sampleScene({ ...scene, links: [] }, 2).layers[1]!.file.parameters.count).toBe(3)
})

it('颜色、同种枚举可直连，不污染复用同一资源的图层', () => {
  const shared = layer()
  const source = layer('basic-shapes', { shapeType: 4 })
  source.file.frame.color = '#12AB34'
  const layers = [source, shared, { ...shared }]
  const scene: Scene = {
    index: 0,
    layers,
    links: validateLinks(
      [edge(0, 'color', 1, 'color'), edge(0, 'shapeType', 1, 'shapeType')],
      layers,
    ),
  }
  const saved = structuredClone(scene)
  const still = sampleScene(scene, 0)
  expect(still.layers[1]!.file.frame.color).toBe('#12AB34')
  expect(still.layers[1]!.file.parameters.shapeType).toBe(4)
  expect(still.layers[2]).toEqual(saved.layers[2])
  expect(scene).toEqual(saved)
})

it('区分连续、整数、枚举与颜色，拒绝类型错配和非数值变换', () => {
  const layers = [layer(), layer(), layer('halftone'), layer('ascii')]
  for (const [key, type] of Object.entries({
    radius: 'number',
    count: 'integer',
    shapeType: 'shapeType',
    color: 'color',
  }))
    expect(portType(layers[0]!, key)).toBe(type)
  expect(portType(layers[2]!, 'toneField')).toBe('toneField')
  expect(portType(layers[3]!, 'glyphField')).toBe('glyphField')
  for (const link of [
    edge(0, 'shapeType', 0, 'count'),
    edge(2, 'toneField', 3, 'glyphField'),
    edge(0, 'color', 1, 'angle'),
    edge(0, 'count', 1, 'color'),
    edge(0, 'color', 1, 'color', 2),
    edge(0, 'shapeType', 1, 'shapeType', 1, 2),
  ])
    expect(() => validateLinks([link], layers)).toThrow()
})

it('严格校验字段、层号、参数、数值范围和总连接数', () => {
  const layers = Array.from({ length: 16 }, () => layer())
  const good = edge(0, 'x', 1, 'y')
  for (const input of [
    null,
    {},
    [null],
    new Array(1),
    [{ ...good, extra: 1 }],
    [{ from: good.from, to: good.to }],
    [{ ...good, from: { ...good.from, extra: 1 } }],
    [{ ...good, to: [] }],
    ...['seed', 'constructor', '__proto__', 'step', ''].map((k) => [edge(0, k, 1, 'x')]),
    ...[-1, 16, 1.5, '0', NaN].map((layer) => [{ ...good, to: { layer, key: 'x' } }]),
    ...[-101, 100.1, Infinity, NaN, '1', null].map((scale) => [{ ...good, scale }]),
    ...[-10001, 10000.1, Infinity, NaN, '0', null].map((offset) => [{ ...good, offset }]),
  ])
    expect(() => validateLinks(input, layers)).toThrow()
  const links = layers.flatMap((_, i) =>
    ['y', 'radius', 'count', 'angle'].map((key) => edge(0, 'x', i, key)),
  )
  expect(MAX_LINKS).toBe(64)
  expect(validateLinks(links, layers)).toHaveLength(MAX_LINKS)
  expect(() => validateLinks([...links, edge(0, 'x', 1, 'x')], layers)).toThrow(/64/)
})

it('拒绝重复输入、自连和间接循环，包含自定义或已连接步长下潜在的数量依赖', () => {
  const layers = [layer('radial-array', { step: 12 }), layer()]
  const first = edge(0, 'x', 1, 'y')
  expect(() => validateLinks([first, edge(1, 'x', 1, 'y')], layers)).toThrow()
  expect(() => validateLinks([edge(0, 'x', 0, 'x')], layers)).toThrow()
  expect(() =>
    validateLinks([first, edge(1, 'y', 1, 'angle'), edge(1, 'angle', 0, 'x')], layers),
  ).toThrow(/循环/)
  const cycle = [edge(0, 'step', 1, 'angle'), edge(1, 'angle', 0, 'count')]
  expect(() => validateLinks(cycle, layers)).toThrow(/循环/)
  expect(() => validateLinks([...cycle, edge(1, 'x', 0, 'step')], layers)).toThrow(/循环/)
})

it('按逆序保存的 64 级连接逐级计算，首尾相接时拒绝整条链', () => {
  const layers = Array.from({ length: 16 }, () => layer())
  const ports = layers.flatMap((_, layer) =>
    ['x', 'y', 'angle', 'jitter'].map((key) => ({ layer, key })),
  )
  const last = { layer: 15, key: 'opacity' }
  const links = ports
    .map((from, i) => ({
      from,
      to: ports[i + 1] ?? last,
      scale: 1,
      offset: 1,
    }))
    .reverse()
  const scene = { index: 0, layers, links: validateLinks(links, layers) }
  expect(sampleScene(scene, 0).layers[15]!.file.parameters.opacity).toBe(64)
  links[63]!.from = last
  expect(() => validateLinks(links, layers)).toThrow(/循环/)
  expect(sampleScene(scene, 0).layers[15]!.file.parameters.opacity).toBe(64)
})

it('等分步长随连接数量变化，并在下游读取前完成。自定义、步长键和显式输入优先', () => {
  const ring = layer('radial-array')
  const layers = [ring, layer('basic-shapes', { count: 12, angle: 18 })]
  const links = [edge(0, 'step', 1, 'x'), edge(1, 'count', 0, 'count')]
  const scene: Scene = { index: 0, layers, links, timeline: { fps: 24, frames: 12 } }
  const x = () => sampleScene(scene, 0).layers[1]!.file.parameters.x
  expect(x()).toBe(30)
  expect(sampleScene({ ...scene, links: [links[1]!] }, 0).layers[0]!.file.parameters.step).toBe(30)
  ring.file.parameters.step = 12
  expect(x()).toBe(12)
  ring.file.parameters.step = 7.5
  ring.keys = [{ frame: 0, key: 'step', value: 7.5, easing: 'hold' }]
  expect(x()).toBe(7.5)
  links.push(edge(1, 'angle', 0, 'step'))
  expect(x()).toBe(18)
})

it('只追踪能传到可见输出的关键帧，包含隐式等分、断路和被覆盖的轨道', () => {
  const layers = [layer(), layer('radial-array'), layer()]
  layers[0]!.visible = layers[1]!.visible = false
  layers[0]!.keys = [{ frame: 0, key: 'x', value: 30, easing: 'linear' }]
  const links = [edge(0, 'color', 2, 'color')]
  const scene = { index: 0, layers, links }
  expect(hasAnimatedOutput(scene)).toBe(false)
  links.push(edge(1, 'step', 2, 'y'), edge(0, 'x', 1, 'count'))
  expect(hasAnimatedOutput(scene)).toBe(true)
  layers[2]!.keys = [{ frame: 1, key: 'y', value: 45, easing: 'linear' }]
  links[2]!.scale = 0
  expect(hasAnimatedOutput(scene)).toBe(false)
  links[2]!.scale = 1
  links.push(edge(0, 'y', 1, 'step'))
  expect(hasAnimatedOutput(scene)).toBe(false)
  links.splice(1, 1)
  expect(hasAnimatedOutput(scene)).toBe(true)
})
