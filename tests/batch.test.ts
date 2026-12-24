import { expect, it } from 'vitest'
import { batchProblem, encodeBatch, createParameterFile } from '../packages/exporters/src'

const frame = { width: 512, height: 256, scale: 0.4 }
const source = {
  index: 0,
  layers: [{ file: createParameterFile('dot-matrix'), visible: true, locked: false }],
}
const settings = { name: '图形-1', factors: [4, 1, 2], svg: true }

it('多规格校验所有倍率、空集合、路径和设备名', () => {
  expect(batchProblem(frame, settings)).toBe('')
  for (const name of ['', '../a', 'a/b', 'NUL', 'com1', 'a'.repeat(49)])
    expect(batchProblem(frame, { ...settings, name })).toBeTruthy()
  for (const factors of [[], [1, 1], [3], [0]])
    expect(batchProblem(frame, { ...settings, svg: false, factors })).toBeTruthy()
  expect(batchProblem({ ...frame, width: 2048 }, settings)).toBe('')
  expect(batchProblem({ ...frame, width: 2049 }, settings)).toBeTruthy()
})

it('中文包内名称写入 UTF-8 标记与中央目录，SVG 保留矢量', async () => {
  const blob = await encodeBatch(source, frame, { ...settings, factors: [] })
  const bytes = await blob.arrayBuffer()
  const data = new DataView(bytes)
  const central = data.getUint32(bytes.byteLength - 6, true)
  expect(data.getUint16(6, true)).toBe(2048)
  expect(data.getUint32(central, true)).toBe(0x02014b50)
  expect(data.getUint16(central + 8, true)).toBe(2048)
  expect(await blob.text()).toContain('图形-1.svg<svg')
})

it('最后一项进度回调中取消也不交付 ZIP', async () => {
  const controller = new globalThis.AbortController()
  await expect(
    encodeBatch(
      source,
      frame,
      { ...settings, factors: [] },
      {
        signal: controller.signal,
        onProgress() {
          controller.abort()
        },
      },
    ),
  ).rejects.toMatchObject({ name: 'AbortError' })
})
