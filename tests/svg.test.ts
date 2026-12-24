import { expect, it } from 'vitest'
import { catalog, circularScale, radialArray } from '../packages/generators/src'
import { renderSvg } from '../packages/renderer/src/svg'

it.each([
  ['concentric-circles', 'circle', 18, 'stroke'],
  ['circular-scale', 'line', 120, 'stroke'],
  ['dot-matrix', 'circle', 729, 'fill'],
  ['radial-array', 'path', 48, 'fill'],
  ['hud-lines', 'polyline', 24, 'stroke'],
] as const)('%s 输出独立的 SVG 矢量图元', (id, tag, count, paint) => {
  const svg = renderSvg(catalog.get(id)!.run())
  expect(svg).toContain(
    'xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"',
  )
  expect(svg.split(`<${tag} `).length - 1).toBe(count)
  expect(svg.split(`${paint}="#3a5bc2"`).length - 1).toBe(count)
  expect(svg).not.toMatch(/<image|<foreignObject|href=|NaN|Infinity|undefined/)
})

it('非方形画布将原点置中，缩放只应用一次，保留主次刻度线宽', () => {
  const svg = renderSvg(circularScale.run({ count: 4, majorEvery: 2 }), {
    width: 801,
    height: 400,
    scale: 0.5,
    color: '#123456',
  })
  expect(svg).toContain('viewBox="0 0 801 400"')
  expect(svg).toContain('transform="translate(400.5 200) scale(0.5)"')
  expect(svg).toContain(
    '<line x1="0" y1="-240" x2="0" y2="-185" fill="none" stroke="#123456" stroke-width="4"/>',
  )
  expect(svg).toContain('stroke-width="2"')
})

it('重叠的叶片保留闭合三次曲线，仅对整组应用透明度', () => {
  const svg = renderSvg(radialArray.run({ count: 2, step: 0, opacity: 35 }))
  expect(svg.match(/M0,-65C80,-89 141,-172 94,-229C174,-167 94,-75 0,-65Z/g)).toHaveLength(2)
  expect(svg.match(/opacity="[^"]*"/g)).toEqual(['opacity="0.35"'])
  expect(svg).toContain('<g transform="translate(320 320) scale(1)" opacity="0.35"')
})
