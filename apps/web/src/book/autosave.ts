import { onMounted, onUnmounted, ref, watch } from 'vue'
import { parseProject, serializeProject } from '@astral/exporters'
import { openRecovery, RecoveryConflict } from './recovery'
import type { useBook } from './book'

export type RecoveryState =
  'loading' | 'ready' | 'pending' | 'saved' | 'restored' | 'error' | 'conflict'

export function useAutosave(book: ReturnType<typeof useBook>, onRestore: () => void) {
  const state = ref<RecoveryState>('loading')
  let store: Awaited<ReturnType<typeof openRecovery>> | undefined
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined
  let revision = 0
  let applying = false
  let disposed = false

  function disable(error: unknown) {
    globalThis.clearTimeout(timer)
    timer = undefined
    store?.close()
    store = undefined
    state.value = error instanceof RecoveryConflict ? 'conflict' : 'error'
  }

  async function flush() {
    if (!store || timer === undefined) return
    globalThis.clearTimeout(timer)
    timer = undefined
    const current = revision
    try {
      await store.save(serializeProject(book.project))
      if (current === revision && !disposed) state.value = 'saved'
    } catch (error) {
      disable(error)
    }
  }

  // Bound the amount of work during a drag without postponing the first commit indefinitely.
  function schedule() {
    if (!store) return
    state.value = 'pending'
    timer ??= globalThis.setTimeout(flush, 180)
  }
  watch(
    () => book.project,
    () => {
      if (applying) return
      revision++
      schedule()
    },
    { flush: 'sync' },
  )

  async function start() {
    try {
      const db = await openRecovery()
      if (disposed) return db.close()
      store = db
      if (db.text === null) {
        state.value = 'ready'
        if (revision) schedule()
        return
      }
      // Neither the persisted copy nor edits made while opening IndexedDB may be overwritten.
      if (revision) {
        db.close()
        store = undefined
        state.value = 'conflict'
        return
      }
      const project = parseProject(db.text)
      applying = true
      try {
        book.restore(project)
      } finally {
        applying = false
      }
      state.value = 'restored'
      onRestore()
    } catch (error) {
      disable(error)
    }
  }

  const doc = globalThis.document
  function visibility() {
    if (doc.hidden) void flush()
  }
  onMounted(() => {
    doc.addEventListener('visibilitychange', visibility)
    globalThis.addEventListener('pagehide', flush)
    void start()
  })
  onUnmounted(() => {
    disposed = true
    doc.removeEventListener('visibilitychange', visibility)
    globalThis.removeEventListener('pagehide', flush)
    void flush()
    store?.close()
  })
  return state
}
