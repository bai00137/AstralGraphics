import { inject, provide, reactive, type InjectionKey } from 'vue'
import { Editor } from '@astral/editor'
import { catalog } from '@astral/generators'
import { hasAnimatedOutput, MAX_LAYERS, type ParameterFile } from '@astral/exporters'

import { plates } from './catalog-meta'

export const numberOf = (i: number) => String(i + 1).padStart(2, '0')

function recentIds(): string[] {
  try {
    const data: unknown = JSON.parse(globalThis.localStorage.getItem('ag-web-recent') ?? '[]')
    return Array.isArray(data) ? data.filter((id) => catalog.has(id)).slice(0, plates.length) : []
  } catch {
    return []
  }
}
class Book extends Editor {
  tab = 0
  track = 'radius'
  expanded = false
  get hasAnimation() {
    return hasAnimatedOutput(this.draft.scene)
  }
  get currentFile() {
    return this.sampled.layers[this.index]!.file
  }
  toggleTrack(key: string) {
    this.expanded = true
    this.track = key
    try {
      this.toggleKey(key)
    } catch (e) {
      this.info(e instanceof Error ? e.message : '无法修改关键帧')
    }
  }
  message = ''
  recent = recentIds()
  info(message: string) {
    this.message = message
  }
  remember(id = this.active.file.generatorId) {
    this.recent = [id, ...this.recent.filter((k) => k !== id)]
    try {
      globalThis.localStorage.setItem('ag-web-recent', JSON.stringify(this.recent))
    } catch {
      /* session only */
    }
  }
  override choose(id: string) {
    if (this.active.locked) return this.info('请先解锁当前图层')
    if (
      id !== this.active.file.generatorId &&
      this.links.some(({ from, to }) => from.layer === this.index || to.layer === this.index)
    )
      this.info('已替换图层并断开相关节点，可撤销')
    else if (this.active.keys?.length && id !== this.active.file.generatorId)
      this.info('已替换图层及其关键帧，可撤销')
    super.choose(id)
    this.remember()
  }
  override apply(file: ParameterFile) {
    if (this.active.locked) return this.info('请先解锁当前图层')
    if (this.active.keys?.length) this.info('预设已替换当前层的关键帧，可撤销')
    super.apply(file)
    this.remember()
  }
  override edit(key: string, value: number | string, merge = false) {
    if (this.isDriven(key)) return this.info('此参数由节点控制，请修改来源或断开连接')
    try {
      super.edit(key, value, merge)
    } catch (e) {
      this.info(e instanceof Error ? e.message : '参数无效，请检查范围')
    }
  }
  override reset() {
    if (!this.active.locked && this.active.keys?.length) this.info('已重置当前层及关键帧，可撤销')
    super.reset()
  }
  override add() {
    const added = super.add()
    if (!added) this.info('每幅最多 ' + MAX_LAYERS + ' 个图层')
    return added
  }
  override duplicate(i: number) {
    const added = super.duplicate(i)
    if (!added) this.info('每幅最多 ' + MAX_LAYERS + ' 个图层')
    return added
  }
}
const key: InjectionKey<ReturnType<typeof createBook>> = Symbol('book')
function createBook() {
  return reactive(new Book(plates.map((p) => p.id)))
}
export function provideBook() {
  const book = createBook()
  provide(key, book)
  return book
}
export function useBook() {
  const book = inject(key)
  if (!book) throw new Error('缺少图录')
  return book
}
