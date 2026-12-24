import { Buffer } from 'node:buffer'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { createParameterFile } from '../packages/exporters/src/parameters'
import type { Scene } from '../packages/exporters/src/scene'
import { animationProblem, encodeAnimation, zip } from '../packages/exporters/src/animation'

const size = { width: 1, height: 1, scale: 1 }
function clip(): Scene {
  return {
    index: 0,
    timeline: { fps: 12, frames: 3 },
    layers: [
      {
        visible: true,
        locked: true,
        file: createParameterFile('concentric-circles'),
        keys: [
          { key: 'opacity', frame: 0, value: 100, easing: 'linear' },
          { key: 'opacity', frame: 2, value: 0, easing: 'linear' },
        ],
      },
    ],
  }
}

// A one-pixel Canvas records group opacity. Split IDAT so frame numbering
// cannot rely on browsers returning exactly one data chunk.
function png(alpha: number) {
  function chunk(name: string, bytes: Buffer) {
    const result = Buffer.alloc(bytes.length + 12)
    result.writeUInt32BE(bytes.length)
    result.write(name, 4)
    bytes.copy(result, 8)
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4)
    return result
  }
  const payload = deflateSync(Buffer.from([0, 0, 0, 0, alpha]))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.from('00000001000000010806000000', 'hex')),
    chunk('IDAT', payload.subarray(0, 4)),
    chunk('IDAT', payload.subarray(4)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
function installCanvas(defer?: (complete: () => void) => void) {
  const encodes = vi.fn()
  const resets: number[] = []
  vi.stubGlobal('document', {
    createElement: () => {
      const id = resets.push(0) - 1
      let alpha = 0
      const context = {
        save() {},
        translate() {},
        scale() {},
        beginPath() {},
        arc() {},
        closePath() {},
        drawImage() {},
        restore() {},
        stroke() {
          alpha = 255
        },
        resetTransform() {},
        globalAlpha: 1,
        fillRect() {
          alpha = Math.round(alpha * this.globalAlpha)
        },
      }
      return {
        // Setting canvas.width clears the backing store even when size is unchanged.
        set width(_width: number) {
          alpha = 0
          resets[id] = resets[id]! + 1
        },
        getContext: () => context,
        toBlob: (done: (blob: Blob) => void) => {
          encodes(alpha)
          const snapshot = new globalThis.Blob([png(alpha)], { type: 'image/png' })
          if (defer) defer(() => done(snapshot))
          else done(snapshot)
        },
      }
    },
  })
  return { encodes, resets }
}
afterEach(() => vi.unstubAllGlobals())

it('无 DOM 时明确提示浏览器依赖', async () => {
  await expect(encodeAnimation(clip(), 'apng', size)).rejects.toThrow(/Canvas/)
})

it.each(['apng', 'zip'] as const)('重复帧共用 PNG，%s 仍逐帧输出进度', async (target) => {
  const { encodes, resets } = installCanvas()
  const source = clip()
  source.layers[0]!.keys![0]!.easing = 'hold'
  const onProgress = vi.fn()
  await encodeAnimation(source, target, size, { onProgress })
  expect(encodes.mock.calls).toEqual([[255], [0]])
  expect(resets).toEqual([2])
  expect(onProgress.mock.calls).toEqual([
    [1, 3],
    [2, 3],
    [3, 3],
  ])
})

it('动态底层与静态顶层共用两块画布，静态层只绘制一次', async () => {
  const { resets } = installCanvas()
  const source = clip()
  source.layers.push({
    visible: true,
    locked: false,
    file: createParameterFile('concentric-circles'),
  })
  await encodeAnimation(source, 'apng', size)
  expect(resets).toEqual([3, 1])
})

it('底图重复后才启用独立缓存，成功后仅汇报一次同步计时', async () => {
  const { resets } = installCanvas()
  const source = clip()
  source.layers.unshift({
    visible: true,
    locked: false,
    file: createParameterFile('concentric-circles'),
  })
  const onTiming = vi.fn()
  await encodeAnimation(source, 'zip', size, { onTiming })
  expect(resets).toEqual([3, 3, 1])
  expect(onTiming).toHaveBeenCalledOnce()
  expect(onTiming.mock.calls[0]![0]).toEqual({
    validate: expect.any(Number),
    sample: expect.any(Number),
    renderSync: expect.any(Number),
    pack: expect.any(Number),
    finalize: expect.any(Number),
  })
})

it('ZIP 分块后目录偏移和中文标记一致，拒绝路径和超长名称', async () => {
  const archive = zip()
  for (const name of ['../file.png', 'dir/file.png', '汉'.repeat(86)]) {
    expect(() => archive.add(new Uint8Array(1), 0, name)).toThrow()
  }
  const bytes = new Uint8Array(4 * 1024 * 1024)
  archive.add(bytes, 0, '图层@1x.png')
  archive.add(new Uint8Array([1]), 1)
  const file = Buffer.from(await archive.finish().arrayBuffer())
  const central = file.readUInt32LE(file.length - 6)
  expect(file.readUInt16LE(6)).toBe(2048)
  expect(file.readUInt16LE(central + 8)).toBe(2048)
  const n = file.readUInt16LE(26)
  expect(file.toString('utf8', 30, 30 + n)).toBe('图层@1x.png')
  expect(file.readUInt16LE(central + 46 + n + 8)).toBe(0)
  expect(file.readUInt32LE(central + 46 + n + 42)).toBe(30 + n + bytes.length)
})

it('APNG 独立解码得到整帧覆盖、循环、精确延时、透明末帧和连续序号', async () => {
  installCanvas()
  const source = clip()
  const progress = vi.fn(() => {
    source.layers[0]!.visible = false
  })
  const blob = await encodeAnimation(source, 'apng', size, { onProgress: progress })
  expect(progress.mock.calls).toEqual([
    [1, 3],
    [2, 3],
    [3, 3],
  ])
  expect(blob.type).toBe('image/apng')
  const file = Buffer.from(await blob.arrayBuffer())
  const frames: Buffer[][] = []
  let next = 0
  const names = []
  for (let pos = 8; pos < file.length;) {
    const n = file.readUInt32BE(pos)
    const type = file.toString('ascii', pos + 4, pos + 8)
    names.push(type)
    const data = file.subarray(pos + 8, pos + 8 + n)
    expect(crc32(file.subarray(pos + 4, pos + 8 + n))).toBe(file.readUInt32BE(pos + 8 + n))
    if (type === 'acTL') expect(data.toString('hex')).toBe('0000000300000000')
    if (type === 'fcTL' || type === 'fdAT') expect(data.readUInt32BE()).toBe(next++)
    if (type === 'fcTL') {
      expect(data.subarray(4).toString('hex')).toBe('000000010000000100000000000000000001000c0000')
      frames.push([])
    }
    if (type === 'IDAT' || type === 'fdAT')
      frames.at(-1)!.push(data.subarray(type === 'fdAT' ? 4 : 0))
    pos += n + 12
  }
  expect(names.slice(0, 4)).toEqual(['IHDR', 'acTL', 'fcTL', 'IDAT'])
  expect(names.at(-1)).toBe('IEND')
  expect(frames.map((parts) => inflateSync(Buffer.concat(parts))[4])).toEqual([255, 128, 0])
})

it('ZIP 目录定位的每张 PNG 与对应静帧完全相同', async () => {
  installCanvas()
  const blob = await encodeAnimation(clip(), 'zip', size)
  expect(blob.type).toBe('application/zip')
  const file = Buffer.from(await blob.arrayBuffer())
  const end = file.subarray(-22)
  expect(end.readUInt32LE()).toBe(0x06054b50)
  expect(end.readUInt16LE(10)).toBe(3)
  let pos = end.readUInt32LE(16)
  for (const [i, alpha] of [255, 128, 0].entries()) {
    expect(file.readUInt32LE(pos)).toBe(0x02014b50)
    const offset = file.readUInt32LE(pos + 42)
    expect(file.readUInt32LE(offset)).toBe(0x04034b50)
    const len = file.readUInt16LE(pos + 28)
    expect(file.toString('ascii', pos + 46, pos + 46 + len)).toBe('frame-000' + i + '.png')
    const start = offset + 30 + len
    const bytes = file.subarray(start, start + file.readUInt32LE(pos + 20))
    expect(bytes).toEqual(png(alpha))
    expect(crc32(bytes)).toBe(file.readUInt32LE(pos + 16))
    pos += 46 + len
  }
  expect(pos).toBe(file.length - 22)
})

it('限制画幅与像素预算，支持默认画幅、全隐藏拦截和中途取消', async () => {
  const source = clip()
  expect(
    animationProblem({ ...source, timeline: undefined }, { ...size, width: 1600, height: 1600 }),
  ).toBe('')
  expect(animationProblem(source, { ...size, width: 4097 })).not.toBe('')
  expect(
    animationProblem(
      { ...source, timeline: { fps: 60, frames: 240 } },
      { ...size, width: 1000, height: 1000 },
    ),
  ).not.toBe('')
  source.layers[0]!.visible = false
  await expect(encodeAnimation(source, 'zip', size)).rejects.toThrow(/显示/)
  installCanvas()
  const cancel = new globalThis.AbortController()
  const progress = vi.fn(() => cancel.abort())
  await expect(
    encodeAnimation(clip(), 'apng', size, { signal: cancel.signal, onProgress: progress }),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(progress).toHaveBeenCalledTimes(1)
})

it('三帧窗口按顺序输出，首帧完成后立即补位且取消后停止补位', async () => {
  const pending: (() => void)[] = []
  installCanvas((done) => pending.push(done))
  const scene = clip()
  scene.timeline!.frames = 6
  scene.layers[0]!.keys![1]!.frame = 5
  const cancel = new globalThis.AbortController()
  const progress: number[] = []
  const job = encodeAnimation(scene, 'apng', size, {
    signal: cancel.signal,
    onProgress(i) {
      progress.push(i)
      if (i === 2) cancel.abort()
    },
  })
  expect(pending).toHaveLength(3)
  pending[2]!()
  pending[0]!()
  await vi.waitFor(() => expect(pending).toHaveLength(4))
  expect(progress).toEqual([1])
  pending[1]!()
  await expect(job).rejects.toMatchObject({ name: 'AbortError' })
  pending[3]!()
  expect(progress).toEqual([1, 2])
  expect(pending).toHaveLength(4)
})
