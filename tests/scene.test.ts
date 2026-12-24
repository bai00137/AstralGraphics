import { expect, it } from 'vitest'
import {
  createParameterFile,
  serializeParameters,
  encodeScene,
  parseScene,
  renderSceneSvg,
  serializeScene,
  MAX_LAYERS,
  MAX_SCENE_BYTES,
  type Layer,
  type Scene,
} from '../packages/exporters/src'

const frame = { width: 721, height: 433, scale: 0.75 }
const base: Layer = {
  file: createParameterFile('hud-lines', { count: 3, opacity: 40 }, 1024, { color: '#0022aa' }),
  visible: true,
  locked: true,
}
const hidden: Layer = {
  file: createParameterFile('dot-matrix', {}, 0, { color: '#ff0000' }),
  visible: false,
  locked: false,
}
const top: Layer = {
  file: createParameterFile('radial-array', { count: 2, step: 180 }, 91, { color: '#008844' }),
  visible: true,
  locked: false,
}
const scene: Scene = { layers: [base, hidden, top], index: 1 }

it('图版快照只保存有序图层和选中项，回读后可精确重绘', async () => {
  const draft = { ...scene, undo: ['x'], zoom: 2 }
  const text = serializeScene(draft)
  expect(JSON.parse(text)).toEqual({ format: 'astralgraphics.plate', version: 1, ...scene })
  const parsed = parseScene(text)
  expect(parsed).toEqual(scene)
  expect(renderSceneSvg(parsed, frame)).toBe(renderSceneSvg(scene, frame))
  const blob = await encodeScene(scene, 'json', frame)
  expect(await blob.text()).toEqual(text)
})

it('正式单生成器 JSON 打开为一个可见未锁定图层', () => {
  const text = serializeParameters(base.file)
  expect(parseScene(text)).toEqual({ layers: [{ ...base, locked: false }], index: 0 })
  expect(() => parseScene(text.padEnd(65537))).toThrow(/64 KiB/)
})

it('拒绝不支持的版本、缺失或多余字段、错误图层状态和越界选区', () => {
  const valid = JSON.parse(serializeScene(scene))
  for (const invalid of [
    { version: 2 },
    { format: 'other' },
    { history: [] },
    { index: -1 },
    { index: 3 },
    { index: 0.5 },
    { index: '1' },
    { layers: [] },
    { layers: Array(MAX_LAYERS + 1).fill(base) },
    { layers: [base, null] },
    { layers: [base, { ...hidden, visible: 0 }] },
    { layers: [base, { ...top, locked: undefined }] },
    { layers: [base, { ...hidden, extra: 'x' }] },
    { layers: [base, { ...hidden, file: { ...hidden.file, seed: -1 } }] },
  ])
    expect(() => parseScene(JSON.stringify({ ...valid, ...invalid }))).toThrow()
  expect(() => parseScene('{')).toThrow(SyntaxError)
  expect(() => parseScene('线'.repeat(Math.ceil(MAX_SCENE_BYTES / 3)))).toThrow(/MiB/)
  expect(() => serializeScene({ ...scene, index: 3 })).toThrow()
  const full = { layers: Array(MAX_LAYERS).fill(base), index: MAX_LAYERS - 1 }
  expect(parseScene(serializeScene(full))).toEqual(full)
})

it('拒绝跨层画幅不一致的文件，防止重排时改变画布', () => {
  for (const key of ['width', 'height', 'scale'] as const) {
    const saved = JSON.parse(serializeScene(scene))
    saved.layers[1].file.frame[key] += 1
    expect(() => parseScene(JSON.stringify(saved))).toThrow(/相同的画幅/)
  }
})

it('SVG 在共享画幅内按层序叠放原生图元，保留锁定层，排除隐藏层', async () => {
  const svg = renderSceneSvg(scene, frame)
  expect(svg).toContain('viewBox="0 0 721 433"')
  expect(svg.split('translate(360.5 216.5) scale(0.75)')).toHaveLength(3)
  expect(svg.match(/<polyline /g)).toHaveLength(6)
  expect(svg.match(/<path /g)).toHaveLength(2)
  expect(svg).toContain('opacity="0.4"')
  expect(svg).toMatch(/#0022aa.*#008844/)
  expect(svg).not.toMatch(/#ff0000|<circle|<image|<text|data-drag/)
  const blob = await encodeScene(scene, 'svg', frame)
  expect(await blob.text()).toBe(svg)
  expect(() => renderSceneSvg(scene, { ...frame, width: 0 })).toThrow()
  await expect(encodeScene(scene, 'png', { ...frame, width: 2049 }, 4)).rejects.toThrow(/8192/)
})

it('全隐藏图版允许保存 JSON，拒绝导出空白图像', async () => {
  const blank = { layers: [hidden], index: 0 }
  expect(parseScene(serializeScene(blank))).toEqual(blank)
  for (const format of ['svg', 'png'] as const)
    await expect(encodeScene(blank, format, frame)).rejects.toThrow(/显示/)
})
