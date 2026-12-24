import { it, expect, afterEach, vi } from 'vitest'
import { usesChunkedSave, writeDocument } from '../apps/web/src/book/document-files'
import { CHUNK_SIZE } from '../apps/web/src/book/chunk-save'

const name = 'AstralGraphics-01.zip'
const blob = new Blob([new Uint8Array(CHUNK_SIZE).fill(127), new Uint8Array([1, 2, 3])])
const id = 'session-1'
function setup() {
  const invoke = vi.fn().mockResolvedValue(undefined)
  const addEventListener = vi.fn()
  const removeEventListener = vi.fn()
  const releaseBuffer = vi.fn()
  vi.stubGlobal('window', {
    __TAURI__: { core: { invoke } },
    chrome: { webview: { addEventListener, removeEventListener, releaseBuffer } },
  })
  const receive = (buffer: ArrayBuffer, key = id) =>
    addEventListener.mock.calls[0]![1]({ additionalData: { id: key }, getBuffer: () => buffer })
  return { invoke, receive, releaseBuffer, removeEventListener }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('浏览器不显示分段保存进度，桌面仅在超过 1 MiB 时启动分段', async () => {
  vi.stubGlobal('window', {})
  const large = blob.slice(0, CHUNK_SIZE + 1)
  expect(usesChunkedSave(large)).toBe(false)
  const { invoke } = setup()
  const small = blob.slice(0, CHUNK_SIZE)
  expect(usesChunkedSave(small)).toBe(false)
  expect(usesChunkedSave(large)).toBe(true)
  invoke.mockResolvedValueOnce(true).mockResolvedValueOnce(null)
  await writeDocument(name, small)
  await writeDocument(name, large)
  expect(invoke.mock.calls.map(([command]) => command)).toEqual(['save_document', 'begin_save'])
})
it('1 MiB 边界保留整包保存，大文件分块发送时不读取整个 Blob', async () => {
  const { invoke } = setup()
  invoke.mockResolvedValueOnce(true).mockResolvedValueOnce({ id, shared: false })
  const whole = vi.spyOn(blob, 'arrayBuffer')
  await writeDocument(name, blob.slice(0, CHUNK_SIZE))
  expect(invoke.mock.calls[0]![0]).toBe('save_document')
  const progress = vi.fn()
  const commit = vi.fn()
  expect(await writeDocument(name, blob, { onProgress: progress, onCommit: commit })).toBe('saved')
  expect(whole).not.toHaveBeenCalled()
  expect(invoke.mock.calls[1]).toEqual(['begin_save', { name, size: blob.size, allowShared: true }])
  expect(invoke.mock.calls[2]![1].byteLength).toBe(CHUNK_SIZE)
  expect(invoke.mock.calls[3]).toEqual([
    'write_chunk',
    new Uint8Array([1, 2, 3]),
    { headers: { 'x-astral-id': id, 'x-astral-offset': String(CHUNK_SIZE) } },
  ])
  expect(invoke.mock.calls[4]).toEqual(['finish_save', { id }])
  expect(progress.mock.calls).toEqual([
    [CHUNK_SIZE, blob.size],
    [blob.size, blob.size],
  ])
  expect(commit).toHaveBeenCalledOnce()
  whole.mockRestore()
})
it.each([true, false])('共享事件先于会话返回 %s 时只写入对应缓冲', async (early) => {
  const { invoke, receive, releaseBuffer, removeEventListener } = setup()
  const buffer = new ArrayBuffer(CHUNK_SIZE)
  const bytes = new Uint8Array(buffer)
  invoke
    .mockImplementationOnce(() => {
      receive(new ArrayBuffer(CHUNK_SIZE), 'old')
      if (early) receive(buffer)
      else globalThis.setTimeout(() => receive(buffer), 0)
      return Promise.resolve({ id, shared: true })
    })
    .mockImplementationOnce(async () => {
      await Promise.resolve()
      expect(bytes[0]).toBe(127)
      expect(bytes[CHUNK_SIZE - 1]).toBe(127)
    })
  expect(await writeDocument(name, blob)).toBe('saved')
  expect(Array.from(bytes.slice(0, 3))).toEqual([1, 2, 3])
  expect(invoke.mock.calls.slice(1)).toEqual([
    ['commit_chunk', { id, offset: 0, length: CHUNK_SIZE }],
    ['commit_chunk', { id, offset: CHUNK_SIZE, length: 3 }],
    ['finish_save', { id }],
  ])
  expect(releaseBuffer).toHaveBeenCalledWith(buffer)
  expect(removeEventListener).toHaveBeenCalledOnce()
})
it('关闭文件对话框不读取数据或创建提交', async () => {
  const { invoke, removeEventListener } = setup()
  invoke.mockResolvedValueOnce(null)
  expect(await writeDocument(name, blob)).toBe('cancelled')
  expect(invoke).toHaveBeenCalledOnce()
  expect(removeEventListener).toHaveBeenCalledOnce()
})
it('末块确认后取消仍禁止替换原件', async () => {
  const { invoke } = setup()
  invoke.mockResolvedValueOnce({ id, shared: false })
  const cancel = new globalThis.AbortController()
  await expect(
    writeDocument(name, blob, {
      signal: cancel.signal,
      onProgress(n, total) {
        if (n === total) cancel.abort()
      },
    }),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(invoke.mock.calls.map((c) => c[0])).toEqual([
    'begin_save',
    'write_chunk',
    'write_chunk',
    'abort_save',
  ])
})
it('等待共享缓冲超时会清理原生会话', async () => {
  vi.useFakeTimers()
  const { invoke, removeEventListener } = setup()
  invoke.mockResolvedValueOnce({ id, shared: true })
  const check = expect(writeDocument(name, blob)).rejects.toThrow(/超时/)
  await vi.advanceTimersByTimeAsync(5000)
  await check
  expect(invoke).toHaveBeenLastCalledWith('abort_save', { id })
  expect(removeEventListener).toHaveBeenCalledOnce()
})
it.each(['write_chunk', 'finish_save'])('失败时关闭会话并保留 %s 原始错误', async (command) => {
  const { invoke } = setup()
  invoke.mockImplementation(async (cmd) => {
    if (cmd === 'begin_save') return { id, shared: false }
    if (cmd === command || cmd === 'abort_save') throw Error(cmd)
  })
  await expect(writeDocument(name, blob)).rejects.toThrow(command)
  expect(invoke).toHaveBeenLastCalledWith('abort_save', { id })
})

it('缺少共享缓冲接口时直接协商普通分段', async () => {
  const invoke = vi.fn().mockResolvedValueOnce({ id, shared: false })
  vi.stubGlobal('window', { __TAURI__: { core: { invoke } } })
  await writeDocument(name, blob)
  expect(invoke.mock.calls[0]).toEqual([
    'begin_save',
    { name, size: blob.size, allowShared: false },
  ])
  expect(invoke.mock.calls.map((c) => c[0])).toEqual([
    'begin_save',
    'write_chunk',
    'write_chunk',
    'finish_save',
  ])
})
