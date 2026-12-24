export const CHUNK_SIZE = 1024 * 1024

type Session = { id: string; shared: boolean }
export type ChunkCore = {
  invoke(
    command: 'begin_save',
    args: { name: string; size: number; allowShared: boolean },
  ): Promise<Session | null>
  invoke(
    command: 'commit_chunk',
    args: { id: string; offset: number; length: number },
  ): Promise<void>
  invoke(
    command: 'write_chunk',
    bytes: Uint8Array,
    options: { headers: { 'x-astral-id': string; 'x-astral-offset': string } },
  ): Promise<void>
  invoke(command: 'finish_save' | 'abort_save', args: { id: string }): Promise<void>
}

export type SaveOptions = {
  signal?: AbortSignal
  onProgress?: (written: number, total: number) => void
  onCommit?: () => void
}

type Receive = (event: { additionalData?: { id?: string }; getBuffer(): ArrayBuffer }) => void
type WebView = {
  addEventListener(name: 'sharedbufferreceived', fn: Receive): void
  removeEventListener(name: 'sharedbufferreceived', fn: Receive): void
  releaseBuffer(buffer: ArrayBuffer): void
}

// WebView2 may deliver the buffer before the Tauri command resolves.
function listen() {
  const host = globalThis.window as Window & { chrome?: { webview?: WebView } }
  const bridge = host.chrome?.webview
  const view = typeof bridge?.releaseBuffer === 'function' ? bridge : undefined
  const buffers = new Map<string, ArrayBuffer>()
  let notify: ((id: string) => void) | undefined
  const receive: Receive = (event) => {
    const id = event.additionalData?.id
    if (!id || buffers.has(id)) return
    buffers.set(id, event.getBuffer())
    notify?.(id)
  }
  view?.addEventListener('sharedbufferreceived', receive)
  return {
    allowShared: !!view,
    async wait(id: string, signal?: AbortSignal) {
      if (!view) throw new Error('无法接收桌面共享缓冲区')
      if (!buffers.has(id)) {
        await new Promise<void>((resolve, reject) => {
          const stop = () => {
            globalThis.clearTimeout(timeout)
            signal?.removeEventListener('abort', cancel)
            notify = undefined
          }
          const cancel = () => {
            stop()
            reject(signal?.reason)
          }
          const timeout = globalThis.setTimeout(() => {
            stop()
            reject(new Error('等待桌面共享缓冲区超时'))
          }, 5000)
          notify = (key) => {
            if (key === id) {
              stop()
              resolve()
            }
          }
          signal?.addEventListener('abort', cancel, { once: true })
        })
      }
      return new Uint8Array(buffers.get(id)!, 0, CHUNK_SIZE)
    },
    close() {
      view?.removeEventListener('sharedbufferreceived', receive)
      for (const buffer of buffers.values()) {
        try {
          view?.releaseBuffer(buffer)
        } catch {
          /* Native teardown may have invalidated it already. */
        }
      }
      buffers.clear()
    },
  }
}

export async function saveChunks(
  core: ChunkCore,
  name: string,
  blob: Blob,
  { signal, onProgress, onCommit }: SaveOptions = {},
) {
  signal?.throwIfAborted()
  const channel = listen()
  let session: Session | null = null
  try {
    session = await core.invoke('begin_save', {
      name,
      size: blob.size,
      allowShared: channel.allowShared,
    })
    if (!session) return 'cancelled'
    const { id, shared } = session
    signal?.throwIfAborted()
    const buffer = shared ? await channel.wait(id, signal) : undefined
    for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE) {
      signal?.throwIfAborted()
      const bytes = new Uint8Array(await blob.slice(offset, offset + CHUNK_SIZE).arrayBuffer())
      signal?.throwIfAborted()
      if (buffer) {
        // Only reuse the mapping once the native side acknowledges the write.
        buffer.set(bytes)
        await core.invoke('commit_chunk', { id, offset, length: bytes.length })
      } else {
        await core.invoke('write_chunk', bytes, {
          headers: { 'x-astral-id': id, 'x-astral-offset': String(offset) },
        })
      }
      onProgress?.(offset + bytes.length, blob.size)
    }
    signal?.throwIfAborted()
    onCommit?.()
    await core.invoke('finish_save', { id })
    return 'saved'
  } catch (error) {
    if (session) await core.invoke('abort_save', { id: session.id }).catch(() => undefined)
    throw error
  } finally {
    channel.close()
  }
}
