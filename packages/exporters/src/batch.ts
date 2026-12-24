import { MAX_FRAME_SIDE, resolveRenderOptions } from '@astral/renderer'
import { zip } from './animation'
import { PNG_MULTIPLIERS } from './images'
import { encodeScene, validateScene, type Scene } from './scene'

type Frame = { width: number; height: number; scale: number }
type Batch = { name: string; factors: number[]; svg: boolean }

export function batchProblem(frame: Frame, batch: Batch) {
  if (
    !/^[A-Za-z0-9_\u4e00-\u9fff-]{1,48}$/.test(batch.name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(batch.name)
  )
    return '名称限 1–48 个汉字、字母、数字、短横线或下划线，不能使用设备名。'
  if (!batch.svg && !batch.factors.length) return '请至少选择一项规格。'
  try {
    resolveRenderOptions(frame)
  } catch {
    return '基础尺寸或缩放无效。'
  }
  if (
    new Set(batch.factors).size !== batch.factors.length ||
    batch.factors.some((n) => !PNG_MULTIPLIERS.includes(n))
  )
    return 'PNG 倍率无效或重复。'
  if (batch.factors.some((n) => Math.max(frame.width, frame.height) * n > MAX_FRAME_SIDE))
    return 'PNG 每边不能超过 8192 px，请减小尺寸或取消高倍率。'
  return ''
}

export async function encodeBatch(
  scene: Scene,
  frame: Frame,
  batch: Batch,
  options: {
    signal?: AbortSignal
    onProgress?: (done: number, total: number) => void
  } = {},
) {
  const { signal, onProgress } = options
  signal?.throwIfAborted()
  const issue = batchProblem(frame, batch)
  if (issue) throw new RangeError(issue)
  const source = validateScene(scene.layers, scene.index, scene.timeline, scene.links)
  const size = { ...frame }
  const entries = [...batch.factors]
    .sort((a, b) => a - b)
    .map((n) => ({ n, name: batch.name + '@' + n + 'x.png' }))
  if (batch.svg) entries.push({ n: 0, name: batch.name + '.svg' })
  const output = zip()
  for (const [i, entry] of entries.entries()) {
    const blob = await encodeScene(source, entry.n ? 'png' : 'svg', size, entry.n || 1)
    signal?.throwIfAborted()
    const bytes = new Uint8Array(await blob.arrayBuffer())
    signal?.throwIfAborted()
    output.add(bytes, i, entry.name)
    onProgress?.(i + 1, entries.length)
    signal?.throwIfAborted()
  }
  return output.finish()
}
