import { afterEach, expect, it, vi } from 'vitest'
import { pngWorkers } from '../packages/exporters/src/png-workers'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function install() {
  const bitmap = { close: vi.fn() }
  const terminate = vi.fn()
  const send = vi.fn()
  vi.stubGlobal('createImageBitmap', async () => bitmap)
  vi.stubGlobal('OffscreenCanvas', class {})
  vi.stubGlobal('ImageBitmapRenderingContext', class {})
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      postMessage = send
    },
  )
  return { bitmap, terminate, send, canvas: {} as HTMLCanvasElement }
}

it('停止线程会结束两个仍在等待的编码，并关闭位图', async () => {
  const { bitmap, terminate, send, canvas } = install()
  const pool = pngWorkers()!
  const results = Promise.allSettled([pool.encode(canvas), pool.encode(canvas)])
  await Promise.resolve()
  expect(send).toHaveBeenCalledTimes(2)
  pool.close()
  pool.close()
  expect((await results).map((x) => x.status)).toEqual(['rejected', 'rejected'])
  expect(terminate).toHaveBeenCalledTimes(2)
  expect(bitmap.close).toHaveBeenCalledTimes(2)
})

it('关闭期间完成的位图不会重新创建线程', async () => {
  const { bitmap, send, canvas } = install()
  const pool = pngWorkers()!
  const pending = pool.encode(canvas)
  pool.close()
  await expect(pending).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
  expect(bitmap.close).toHaveBeenCalledOnce()
})

it('无响应的工作线程在超时后终止，允许调用方回退', async () => {
  vi.useFakeTimers()
  const { bitmap, terminate, canvas } = install()
  const pool = pngWorkers()!
  const rejected = expect(pool.encode(canvas)).rejects.toThrow(/线程/)
  await vi.advanceTimersByTimeAsync(15000)
  await rejected
  pool.close()
  expect(terminate).toHaveBeenCalledOnce()
  expect(bitmap.close).toHaveBeenCalledOnce()
})
