import { afterEach, expect, it, vi } from 'vitest'
import { openRecovery, RecoveryConflict } from '../apps/web/src/book/recovery'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Keep transaction completion under test control. Browser tests exercise real IndexedDB.
function recoveryStore(value?: unknown) {
  const writes: unknown[] = []
  let commit: () => void
  const close = vi.fn()
  const transaction = vi.fn(() => {
    let saved: unknown
    const read = { result: value === undefined ? null : { value }, onsuccess: () => {} }
    const tx = {
      objectStore: () => ({
        openCursor: () => {
          globalThis.queueMicrotask(() => {
            read.onsuccess()
            if (saved === undefined) tx.oncomplete()
          })
          return read
        },
        put(record: unknown) {
          writes.push(record)
          saved = record
          commit = () => {
            value = record
            tx.oncomplete()
          }
        },
      }),
      onabort: () => {},
      oncomplete: () => {},
      abort: () => tx.onabort(),
    }
    return tx
  })
  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: { transaction, close }, onsuccess: () => {} }
      globalThis.queueMicrotask(() => request.onsuccess())
      return request
    },
  })
  return { writes, close, finish: () => commit() }
}

it('只在事务完成后确认，合并排队的编辑，关闭时仍排空待写项', async () => {
  const store = recoveryStore()
  const session = await openRecovery()
  expect(session.text).toBeNull()
  const acknowledged = vi.fn()
  const first = session.save('A').then(acknowledged)
  await vi.waitFor(() => expect(store.writes).toHaveLength(1))
  const second = session.save('B')
  const latest = session.save('C')
  session.close()
  await expect(session.save('D')).rejects.toThrow()
  expect(acknowledged).not.toHaveBeenCalled()
  expect(store.close).not.toHaveBeenCalled()
  expect(store.writes).toHaveLength(1)
  store.finish()
  await first
  await vi.waitFor(() => expect(store.writes).toHaveLength(2))
  expect(store.writes).toEqual([
    { revision: 1, text: 'A' },
    { revision: 2, text: 'C' },
  ])
  store.finish()
  await Promise.all([second, latest])
  expect(store.close).toHaveBeenCalledOnce()
})

it('旧标签页不得覆盖另一标签页已经提交的快照', async () => {
  const store = recoveryStore({ revision: 7, text: 'A' })
  const a = await openRecovery()
  const b = await openRecovery()
  expect(a.text).toBe('A')
  const saved = a.save('B')
  await vi.waitFor(() => expect(store.writes).toHaveLength(1))
  store.finish()
  await saved
  await expect(b.save('C')).rejects.toBeInstanceOf(RecoveryConflict)
  expect(store.writes).toEqual([{ revision: 8, text: 'B' }])
  a.close()
  b.close()
})

it('拒绝损坏的恢复记录并释放连接', async () => {
  const store = recoveryStore({ revision: -1, text: 'A' })
  await expect(openRecovery()).rejects.toThrow()
  expect(store.close).toHaveBeenCalledOnce()
  expect(store.writes).toHaveLength(0)
})

it('禁用存储时报告不可用', async () => {
  vi.stubGlobal('indexedDB', undefined)
  await expect(openRecovery()).rejects.toThrow()
})

it('打开超时后释放迟到的连接', async () => {
  vi.useFakeTimers()
  const close = vi.fn()
  const request = { result: { close }, onsuccess: () => {} }
  vi.stubGlobal('indexedDB', { open: () => request })
  const result = expect(openRecovery()).rejects.toThrow()
  await vi.runAllTimersAsync()
  await result
  request.onsuccess()
  expect(close).toHaveBeenCalledOnce()
})

it('升级受其他连接阻塞时拒绝打开并取消迟到的升级', async () => {
  const abort = vi.fn()
  const request = { transaction: { abort }, onblocked: () => {}, onupgradeneeded: () => {} }
  vi.stubGlobal('indexedDB', { open: () => request })
  const result = expect(openRecovery()).rejects.toThrow()
  request.onblocked()
  await result
  request.onupgradeneeded()
  expect(abort).toHaveBeenCalledOnce()
})

it('写入超时后保留旧记录并拒绝待写项', async () => {
  vi.useFakeTimers()
  const store = recoveryStore({ revision: 4, text: 'A' })
  const session = await openRecovery()
  const first = expect(session.save('B')).rejects.toThrow(/超时/)
  await vi.advanceTimersByTimeAsync(0)
  const second = expect(session.save('C')).rejects.toThrow(/超时/)
  await vi.runAllTimersAsync()
  await Promise.all([first, second])
  expect(store.writes).toEqual([{ revision: 5, text: 'B' }])
  session.close()
  const reopened = await openRecovery()
  expect(reopened.text).toBe('A')
  reopened.close()
})
