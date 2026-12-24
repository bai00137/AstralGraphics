import { expect, it } from 'vitest'
import { createParameterFile } from '../packages/exporters/src'
import { createLayerPreview } from '../apps/web/src/book/layer-preview'
import { renderSvgElements } from '../packages/renderer/src'
import { catalog } from '../packages/generators/src'

it.each(['halftone', 'concentric-circles'])('%s 往返调参复用前一帧且匹配直接渲染', (id) => {
  const render = createLayerPreview()
  const file = createParameterFile(id)
  const first = render(file, true)
  const next = createParameterFile(id, { count: 20 })
  expect(render(next, true).markup).not.toBe(first.markup)
  expect(render(structuredClone(file), true)).toBe(first)
  expect(render(next, true).markup).toEqual(
    renderSvgElements(catalog.get(id)!.run(next.parameters, next.seed), next.frame.color),
  )
  expect(render({ ...next, frame: { ...next.frame, color: '#123abc' } }, true).markup).toContain(
    '#123abc',
  )
  expect(render(file, true)).not.toBe(first)
})

it('取消激活时丢弃回退缓存，改变种子重新绘制', () => {
  const render = createLayerPreview()
  const file = createParameterFile('halftone')
  const first = render(file, true)
  const next = { ...file, seed: 99 }
  expect(render(next, true)).not.toBe(first)
  render(next, false)
  expect(render(file, true)).not.toBe(first)
})
