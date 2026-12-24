import { pngWorkers } from './png-workers'
import { resolveRenderOptions } from '@astral/renderer'
import {
  animationSurfaces,
  encodeLayers,
  MAX_PARALLEL_PIXELS,
  sameLayer,
  validateScene,
  type Scene,
} from './scene'
import type { ParameterFile } from './parameters'
import { DEFAULT_TIMELINE, sampleScene, validateTimeline } from './timeline'

type Frame = { width: number; height: number; scale: number }
type Bytes = Uint8Array<ArrayBuffer>
type Timing = {
  validate: number
  sample: number
  renderSync: number
  pack: number
  finalize: number
}
type Options = {
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  /** Synchronous work in milliseconds. Excludes async PNG and Blob waits. */
  onTiming?: (timing: Timing) => void
}
const outputLimit = 192 * 1024 * 1024

export function animationProblem(scene: Scene, frame: Frame): string {
  if (!scene.layers.some((layer) => layer.visible)) return '请先显示至少一个图层'
  const timing = scene.timeline ?? DEFAULT_TIMELINE
  try {
    validateTimeline(timing)
  } catch {
    return '请选择 2 至 240 帧，每秒 1 至 60 帧'
  }
  if (
    ![frame.width, frame.height].every((side) => Number.isInteger(side) && side > 0 && side <= 4096)
  )
    return '动画每边应为 1 至 4096 整数像素'
  if (frame.width * frame.height * timing.frames > 160_000_000)
    return '动画总像素超过 1.6 亿，请降低尺寸或帧数'
  try {
    resolveRenderOptions(frame)
  } catch {
    return '动画画幅或缩放无效'
  }
  return ''
}

// PNG and ZIP share the same CRC-32 polynomial.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})
function crc32(bytes: Bytes, previous = 0) {
  let crc = previous ^ 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]!) & 255]!
  return (crc ^ 0xffffffff) >>> 0
}

class Output {
  private parts: Bytes[] = []
  private blocks: Blob[] = []
  private pending = 0
  size = 0
  append(...parts: Bytes[]) {
    for (const part of parts) {
      this.size += part.byteLength
      if (this.size > outputLimit) throw new RangeError('动画超过 192 MiB，请降低尺寸或帧数')
      this.parts.push(part)
      this.pending += part.byteLength
      // Retire typed arrays incrementally instead of keeping up to 192 MiB
      // of backing stores live when constructing the final Blob.
      if (this.pending >= 4 * 1024 * 1024) {
        this.blocks.push(new globalThis.Blob(this.parts))
        this.parts = []
        this.pending = 0
      }
    }
  }
  finish(type: string) {
    return new globalThis.Blob([...this.blocks, ...this.parts], { type })
  }
}

// All APNG integers are big endian. Each frame replaces the entire canvas,
// including transparent pixels. IDAT and fdAT carry the original zlib stream.
function chunk(type: string, length: number, write?: (data: DataView, bytes: Bytes) => void) {
  const bytes = new Uint8Array(12 + length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, length)
  for (let i = 0; i < 4; i++) bytes[i + 4] = type.charCodeAt(i)
  write?.(new DataView(bytes.buffer, 8, length), bytes.subarray(8, -4))
  view.setUint32(length + 8, crc32(bytes.subarray(4, -4)))
  return bytes
}

function apng({ width, height }: Frame, frames: number, fps: number) {
  const file = new Output()
  let sequence = 0
  return {
    add(png: Bytes, i: number) {
      const data = new DataView(png.buffer)
      if (
        data.getUint32(0) !== 0x89504e47 ||
        data.getUint32(12) !== 0x49484452 ||
        data.getUint32(16) !== width ||
        data.getUint32(20) !== height ||
        png[24] !== 8 ||
        png[25] !== 6 ||
        png[28] !== 0
      )
        throw new Error('浏览器未提供兼容的 RGBA PNG，请尝试导出 PNG 序列')
      if (!i) {
        file.append(
          png.subarray(0, 33),
          chunk('acTL', 8, (view) => view.setUint32(0, frames)),
        )
      }
      file.append(
        chunk('fcTL', 26, (view) => {
          view.setUint32(0, sequence++)
          view.setUint32(4, width)
          view.setUint32(8, height)
          view.setUint16(20, 1)
          view.setUint16(22, fps)
          // x, y, dispose_op (NONE) and blend_op (SOURCE) default to zero.
        }),
      )
      let found = false
      for (let p = 33; p + 12 <= png.length;) {
        const n = data.getUint32(p)
        const end = p + 12 + n
        if (end > png.length) throw new Error('PNG 数据不完整')
        if (data.getUint32(p + 4) === 0x49444154) {
          found = true
          if (!i) file.append(png.subarray(p, end))
          else {
            // Reuse the browser's immutable IDAT payload. Only fdAT framing
            // and its CRC change, even when one encoded frame is reused.
            const header = new Uint8Array(12)
            const view = new DataView(header.buffer)
            view.setUint32(0, n + 4)
            view.setUint32(4, 0x66644154) // fdAT
            view.setUint32(8, sequence++)
            const payload = png.subarray(p + 8, end - 4)
            const trailer = new Uint8Array(4)
            new DataView(trailer.buffer).setUint32(0, crc32(payload, crc32(header.subarray(4))))
            file.append(header, payload, trailer)
          }
        }
        p = end
      }
      if (!found) throw new Error('缺少 PNG 图像数据')
    },
    finish() {
      file.append(chunk('IEND', 0))
      return file.finish('image/apng')
    },
  }
}

// PNGs are already compressed. ZIP store mode keeps each byte intact.
// Fields in the local record also appear two bytes later in the central header.
export function zip() {
  const file = new Output()
  const directory: Bytes[] = []
  return {
    add(png: Bytes, i: number, filename = 'frame-' + String(i).padStart(4, '0') + '.png') {
      const name = new globalThis.TextEncoder().encode(filename)
      if (
        name.length > 255 ||
        !/^[\p{Script=Han}A-Za-z0-9_-][\p{Script=Han}A-Za-z0-9.@_-]*$/u.test(filename)
      )
        throw new TypeError('无效的 ZIP 文件名')
      const header = new Uint8Array(30)
      const local = new DataView(header.buffer)
      local.setUint32(0, 0x04034b50, true)
      local.setUint16(4, 20, true)
      if (name.length !== filename.length) local.setUint16(6, 1 << 11, true)
      local.setUint16(12, 33, true) // Fixed DOS date 1980-01-01.
      local.setUint32(14, crc32(png), true)
      local.setUint32(18, png.length, true)
      local.setUint32(22, png.length, true)
      local.setUint16(26, name.length, true)
      const entry = new Uint8Array(46 + name.length)
      const central = new DataView(entry.buffer)
      central.setUint32(0, 0x02014b50, true)
      central.setUint16(4, 20, true)
      entry.set(header.subarray(4), 6)
      central.setUint32(42, file.size, true)
      entry.set(name, 46)
      directory.push(entry)
      file.append(header, name, png)
    },
    finish() {
      const start = file.size
      file.append(...directory)
      const end = new Uint8Array(22)
      const view = new DataView(end.buffer)
      view.setUint32(0, 0x06054b50, true)
      view.setUint16(8, directory.length, true)
      view.setUint16(10, directory.length, true)
      view.setUint32(12, file.size - start, true)
      view.setUint32(16, start, true)
      file.append(end)
      return file.finish('application/zip')
    },
  }
}

export async function encodeAnimation(
  scene: Scene,
  target: 'apng' | 'zip',
  frame: Frame,
  options: Options = {},
): Promise<Blob> {
  const { signal, onProgress, onTiming } = options
  const timing = onTiming
    ? { validate: 0, sample: 0, renderSync: 0, pack: 0, finalize: 0 }
    : undefined
  const now = () => (timing ? globalThis.performance.now() : 0)
  const start = now()
  signal?.throwIfAborted()
  if (target !== 'apng' && target !== 'zip') throw new TypeError('不支持的动画格式')
  const problem = animationProblem(scene, frame)
  if (problem) throw new RangeError(problem)
  // Freeze the validated source and output dimensions before yielding to the browser.
  const snapshot = validateScene(scene.layers, scene.index, scene.timeline, scene.links)
  const size = { ...frame }
  if (timing) timing.validate = now() - start
  const { frames, fps } = snapshot.timeline ?? DEFAULT_TIMELINE
  const output = target === 'apng' ? apng(size, frames, fps) : zip()
  const surfaces = animationSurfaces()
  const pixels = size.width * size.height
  let pool =
    frames >= 24 &&
    pixels >= 90000 &&
    pixels <= MAX_PARALLEL_PIXELS &&
    snapshot.layers.filter((l) => l.visible).length > 1
      ? pngWorkers()
      : undefined
  let finished = false
  let previous: ParameterFile[] = []
  let encoded: Promise<Bytes> | undefined
  async function render(files: ParameterFile[]) {
    const t = now()
    const workers = pool
    const pending = encodeLayers(files, size, 1, surfaces, workers?.encode)
    if (timing) timing.renderSync += now() - t
    const png = await pending.catch((error) => {
      signal?.throwIfAborted()
      if (!workers || finished) throw error
      pool = undefined
      workers.close()
      // The shared canvas may already hold a later frame. Redraw this sample.
      return encodeLayers(files, size, 1)
    })
    signal?.throwIfAborted()
    return new Uint8Array(await png.arrayBuffer())
  }
  function sample(i: number) {
    const t = now()
    const files = sampleScene(snapshot, i)
      .layers.filter((layer) => layer.visible)
      .map((layer) => layer.file)
    const changed = !files.every((file, j) => previous[j] && sameLayer(file, previous[j]))
    if (timing) timing.sample += now() - t
    if (!encoded || changed) {
      encoded = render(files)
      previous = files
    }
    return encoded
  }
  // toBlob snapshots synchronously. Refill the window as each ordered
  // frame retires, without waiting for the slowest encode in a whole batch.
  const windowSize = pool ? 2 : pixels <= MAX_PARALLEL_PIXELS ? 3 : 1
  function schedule(i: number) {
    const pending = sample(i)
    // A later frame may reject first, or never be awaited after cancellation.
    // Observe rejection immediately while preserving it for the ordered await.
    void pending.catch(() => undefined)
    return pending
  }
  const stop = () => pool?.close()
  signal?.addEventListener('abort', stop, { once: true })
  try {
    const queue = Array.from({ length: Math.min(windowSize, frames) }, (_, i) => schedule(i))
    let lastYield = Date.now()
    for (let i = 0; i < frames; i++) {
      const bytes = await queue.shift()!
      signal?.throwIfAborted()
      const t = now()
      output.add(bytes, i)
      if (timing) timing.pack += now() - t
      onProgress?.(i + 1, frames)
      signal?.throwIfAborted()
      if (i + windowSize < frames) {
        if (Date.now() - lastYield >= 32) {
          await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0))
          signal?.throwIfAborted()
          lastYield = Date.now()
        }
        queue.push(schedule(i + windowSize))
      }
    }
    const t = now()
    const result = output.finish()
    if (timing) {
      timing.finalize = now() - t
      onTiming?.(timing)
    }
    return result
  } finally {
    finished = true
    signal?.removeEventListener('abort', stop)
    stop()
  }
}
