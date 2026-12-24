// Self-contained so the offline single-file build needs no worker URL on disk.
// Only pixels cross the boundary. No project data is interpolated into code.
function encodeBitmap() {
  const canvas = new globalThis.OffscreenCanvas(1, 1)
  const ctx = canvas.getContext('bitmaprenderer')
  globalThis.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
    try {
      if (!ctx) throw new Error()
      canvas.width = data.width
      canvas.height = data.height
      ctx.transferFromImageBitmap(data)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      globalThis.postMessage(blob)
    } catch {
      globalThis.postMessage(null)
    } finally {
      data.close()
    }
  }
}

// Each worker owns at most one snapshot. The caller bounds the ordered window.
export function pngWorkers() {
  if (
    !globalThis.Worker ||
    !globalThis.createImageBitmap ||
    !globalThis.OffscreenCanvas ||
    !globalThis.ImageBitmapRenderingContext
  )
    return
  const idle: Worker[] = []
  const running = new Map<Worker, () => void>()
  let closed = false
  function close() {
    closed = true
    for (const worker of idle.splice(0)) worker.terminate()
    for (const fail of [...running.values()]) fail()
  }
  function create() {
    const url = globalThis.URL.createObjectURL(
      new globalThis.Blob(['(', encodeBitmap.toString(), ')()'], { type: 'text/javascript' }),
    )
    try {
      return new globalThis.Worker(url)
    } finally {
      globalThis.URL.revokeObjectURL(url)
    }
  }
  async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
    const bitmap = await globalThis.createImageBitmap(canvas)
    try {
      if (closed) throw new Error()
      const worker = idle.pop() ?? create()
      return await new Promise<Blob>((resolve, reject) => {
        const fail = () => {
          globalThis.clearTimeout(timeout)
          running.delete(worker)
          worker.terminate()
          reject(new Error('PNG 工作线程不可用'))
        }
        const timeout = globalThis.setTimeout(fail, 15000)
        running.set(worker, fail)
        worker.onerror = (event) => {
          event.preventDefault()
          fail()
        }
        worker.onmessageerror = fail
        worker.onmessage = ({ data }) => {
          if (!(data instanceof globalThis.Blob) || data.type !== 'image/png' || !data.size)
            return fail()
          running.delete(worker)
          globalThis.clearTimeout(timeout)
          idle.push(worker)
          resolve(data)
        }
        try {
          worker.postMessage(bitmap, [bitmap])
        } catch {
          fail()
        }
      })
    } finally {
      bitmap.close()
    }
  }
  return { encode, close }
}
