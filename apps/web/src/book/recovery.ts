/* global IDBDatabase */
const storeName = 'snapshots'
const key = 'latest'
const timeout = 4000
type Snapshot = { revision: number; text: string }
type Update = { previous: Snapshot | null; text: string }

export class RecoveryConflict extends Error {
  constructor() {
    super('其他页面已更新本机工程，请手动保存')
  }
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open('astralgraphics-recovery', 1)
    let abandoned = false
    const fail = () => {
      abandoned = true
      globalThis.clearTimeout(timer)
      reject(new Error('无法打开本机恢复存储'))
    }
    const timer = globalThis.setTimeout(fail, timeout)
    request.onerror = request.onblocked = fail
    request.onupgradeneeded = () => {
      if (abandoned) request.transaction?.abort()
      else request.result.createObjectStore(storeName)
    }
    request.onsuccess = () => {
      globalThis.clearTimeout(timer)
      const db = request.result
      if (abandoned) return db.close()
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

function check(value: unknown): Snapshot {
  if (
    !value ||
    typeof value !== 'object' ||
    !('revision' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !('text' in value) ||
    typeof value.text !== 'string' ||
    !value.text
  )
    throw new Error('本机恢复记录损坏')
  return { revision: value.revision, text: value.text }
}

// Compare and write in the same readwrite transaction, even across tabs.
function transact(db: IDBDatabase, update?: Update): Promise<Snapshot | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, update ? 'readwrite' : 'readonly')
    const store = tx.objectStore(storeName)
    const request = store.openCursor(key)
    let result: Snapshot | null = null
    const timer = globalThis.setTimeout(() => {
      reject(new Error('本机存储超时'))
      try {
        tx.abort()
      } catch {
        // An already committing transaction cannot be cancelled.
      }
    }, timeout)
    tx.onabort = () => {
      globalThis.clearTimeout(timer)
      reject(tx.error ?? new Error('本机存储操作已中止'))
    }
    tx.oncomplete = () => {
      globalThis.clearTimeout(timer)
      resolve(result)
    }
    request.onsuccess = () => {
      try {
        result = request.result ? check(request.result.value) : null
        if (!update) return
        if (
          result?.revision !== update.previous?.revision ||
          result?.text !== update.previous?.text
        )
          throw new RecoveryConflict()
        result = check({ revision: (result?.revision ?? 0) + 1, text: update.text })
        store.put(result, key)
      } catch (error) {
        reject(error)
        tx.abort()
      }
    }
  })
}

export async function openRecovery() {
  const db = await connect()
  let snapshot: Snapshot | null
  try {
    snapshot = await transact(db)
  } catch (error) {
    db.close()
    throw error
  }
  // Only the newest pending edit matters. A failed commit stops the chain
  // rather than allowing a queued version to overwrite the last good record.
  let closed = false
  let pending: string | undefined
  let tail = Promise.resolve()
  return {
    text: snapshot?.text ?? null,
    save(text: string): Promise<void> {
      if (closed) return Promise.reject(new Error('本机恢复存储已关闭'))
      if (pending === undefined) {
        tail = tail.then(async () => {
          const text = pending!
          pending = undefined
          snapshot = await transact(db, { previous: snapshot, text })
        })
      }
      pending = text
      return tail
    },
    close() {
      if (closed) return
      closed = true
      const release = () => db.close()
      void tail.then(release, release)
    },
  }
}
