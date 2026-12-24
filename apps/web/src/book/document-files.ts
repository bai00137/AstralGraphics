import { parsePreset } from './preset-library'
import { MAX_PARAMETER_BYTES, MAX_PROJECT_BYTES, parseDocument } from '@astral/exporters'
import type { Editor, Draft } from '@astral/editor'

import { CHUNK_SIZE, saveChunks, type ChunkCore, type SaveOptions } from './chunk-save'

type DesktopCore = ChunkCore & {
  invoke(command: 'open_preset'): Promise<string | null>
  invoke(command: 'open_document'): Promise<{ name: string; text: string } | null>
  invoke(
    command: 'save_document',
    bytes: Uint8Array,
    options: { headers: { 'x-astral-name': string } },
  ): Promise<boolean>
}

function desktopCore() {
  const host = globalThis.window as Window & { __TAURI__?: { core: DesktopCore } }
  const core = host?.__TAURI__?.core
  return typeof core?.invoke === 'function' ? core : undefined
}

export const isDesktop = () => !!desktopCore()

export function usesChunkedSave(blob: Blob, core = desktopCore()) {
  return !!core && blob.size > CHUNK_SIZE
}

export function fileMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message || fallback
  return typeof error === 'string' && error ? error : fallback
}

export async function readDocument(file?: File) {
  if (file) {
    if (file.size > MAX_PROJECT_BYTES) throw new RangeError('工程文件不能超过 4 MiB')
    const text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    )
    return { name: file.name, data: parseDocument(text) }
  }
  const selected = await desktopCore()?.invoke('open_document')
  return selected ? { name: selected.name, data: parseDocument(selected.text) } : null
}

type DocumentTarget = Pick<Editor, 'project' | 'isCurrentProject' | 'restore' | 'seek'> & {
  draft: Pick<Draft, 'commit'>
}

export async function openDocument(editor: DocumentTarget, file?: File) {
  const before = editor.project
  const selected = await readDocument(file)
  if (!selected) return null
  if (!editor.isCurrentProject(before)) throw new Error('当前工程已变化，请重新打开文件')
  const { name, data } = selected
  if ('plates' in data) {
    if (
      !globalThis.confirm(
        '打开工程会替换全部图版并清空撤销历史，自动保存时会替换本机恢复副本。继续打开吗？',
      )
    )
      return null
    editor.restore(data)
    return { name, project: true }
  }
  editor.draft.commit(data)
  editor.seek(0)
  return { name, project: false }
}

export async function writeDocument(name: string, blob: Blob, options?: SaveOptions) {
  const core = desktopCore()
  if (core) {
    if (usesChunkedSave(blob, core)) return saveChunks(core, name, blob, options)
    const saved = await core.invoke('save_document', new Uint8Array(await blob.arrayBuffer()), {
      headers: { 'x-astral-name': name },
    })
    return saved ? 'saved' : 'cancelled'
  }
  const a = globalThis.document.createElement('a')
  a.href = globalThis.URL.createObjectURL(blob)
  a.download = name
  try {
    a.click()
    return 'download'
  } finally {
    globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(a.href), 30000)
  }
}

if (globalThis.location?.hash === '#profile-save' && isDesktop())
  Object.assign(globalThis, { profileSave: writeDocument })

export async function readPreset(file?: File) {
  if (file) {
    if (!file.name.toLowerCase().endsWith('.agpreset')) throw new Error('请选择 .agpreset 文件')
    if (file.size > MAX_PARAMETER_BYTES) throw new RangeError('预设文件不能超过 64 KiB')
    const text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    )
    return parsePreset(text)
  }
  const selected = await desktopCore()?.invoke('open_preset')
  return selected == null ? null : parsePreset(selected)
}
