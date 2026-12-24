import { afterEach, expect, it, vi } from 'vitest'
import { Editor } from '../packages/editor/src'
import { catalog } from '../packages/generators/src'
import {
  createParameterFile,
  serializeParameters,
  serializeProject,
} from '../packages/exporters/src'
import {
  fileMessage,
  isDesktop,
  openDocument,
  readDocument,
  writeDocument,
} from '../apps/web/src/book/document-files'

function stubDesktop(invoke: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('window', { __TAURI__: { core: { invoke } } })
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('桌面打开只请求系统选择文件，单层参数沿用图版迁移规则', async () => {
  const file = createParameterFile('streams', {}, 42)
  const name = '流光.json'
  const invoke = vi.fn().mockResolvedValue({ name, text: serializeParameters(file) })
  stubDesktop(invoke)
  expect(isDesktop()).toBe(true)
  await expect(readDocument()).resolves.toEqual({
    name,
    data: { layers: [{ file, locked: false, visible: true }], index: 0 },
  })
  expect(invoke).toHaveBeenCalledWith('open_document')
})

it('桌面保存发送原始二进制和建议文件名，只有原生写入成功才算保存', async () => {
  const invoke = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  stubDesktop(invoke)
  const bytes = new Uint8Array([0, 255, 128, 1])
  const blob = new Blob([bytes])
  await expect(writeDocument('AstralGraphics-01.png', blob)).resolves.toBe('saved')
  expect(invoke).toHaveBeenCalledWith('save_document', bytes, {
    headers: { 'x-astral-name': 'AstralGraphics-01.png' },
  })
  await expect(writeDocument('AstralGraphics-01.png', blob)).resolves.toBe('cancelled')
})

it('Web 上传读取用户所选文件，拒绝无法解码的 UTF-8 与超限输入', async () => {
  vi.stubGlobal('window', {})
  expect(isDesktop()).toBe(false)
  const file = createParameterFile('streams', {}, 77)
  const upload = new File([serializeParameters(file)], '流光.json')
  await expect(readDocument(upload)).resolves.toMatchObject({
    name: '流光.json',
    data: { layers: [{ file }] },
  })
  await expect(readDocument(new File([new Uint8Array([255])], 'bad.json'))).rejects.toThrow(/utf/i)
  const large = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.json')
  await expect(readDocument(large)).rejects.toThrow(/4 MiB/)
})

it('Web 保留下载请求与文件名，下载后释放对象 URL', async () => {
  vi.useFakeTimers()
  const link = { href: '', download: '', click: vi.fn() }
  const blob = new Blob(['{}'])
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('document', { createElement: () => link })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:export', revokeObjectURL })
  const name = 'AstralGraphics.astralgraphics'
  await expect(writeDocument(name, blob)).resolves.toBe('download')
  expect(link).toMatchObject({ download: name, href: 'blob:export' })
  expect(link.click).toHaveBeenCalledOnce()
  expect(revokeObjectURL).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
})

it('取消选择、拒绝覆盖和文件无效都保留历史，确认打开完整工程才替换图版', async () => {
  const editor = new Editor([...catalog.keys()])
  const selected = { name: '工程.astralgraphics', text: serializeProject(editor.project) }
  editor.add()
  const invoke = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...selected, text: 'broken' })
    .mockResolvedValue(selected)
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  stubDesktop(invoke)
  vi.stubGlobal('confirm', confirm)
  await expect(openDocument(editor)).resolves.toBeNull()
  await expect(openDocument(editor)).rejects.toThrow(/JSON/)
  expect(confirm).not.toHaveBeenCalled()
  await expect(openDocument(editor)).resolves.toBeNull()
  expect(editor.draft.past).toHaveLength(1)
  expect(editor.layers).toHaveLength(2)
  await expect(openDocument(editor)).resolves.toEqual({ name: selected.name, project: true })
  expect(editor.draft.past).toHaveLength(0)
  expect(editor.layers).toHaveLength(1)
})

it('等待文件时其他图版发生修改，回到原图版也不能覆盖新内容', async () => {
  const editor = new Editor([...catalog.keys()])
  const selected = { name: '工程.astralgraphics', text: serializeProject(editor.project) }
  const invoke = vi.fn().mockResolvedValue(selected)
  const confirm = vi.fn().mockReturnValue(true)
  stubDesktop(invoke)
  vi.stubGlobal('confirm', confirm)
  const pending = openDocument(editor)
  editor.browse(1)
  editor.add()
  editor.browse(0)
  await expect(pending).rejects.toThrow(/变化/)
  expect(confirm).not.toHaveBeenCalled()
  expect(editor.drafts[1]!.scene.layers).toHaveLength(2)
})

it('原生读写错误保留中文原因，不退回浏览器下载', async () => {
  const invoke = vi.fn().mockRejectedValueOnce('无法读取工程').mockRejectedValueOnce('文件正在使用')
  stubDesktop(invoke)
  const message = (error: unknown) => fileMessage(error, '文件操作失败')
  await expect(readDocument().catch(message)).resolves.toBe('无法读取工程')
  await expect(writeDocument('AstralGraphics-01.svg', new Blob()).catch(message)).resolves.toBe(
    '文件正在使用',
  )
})
