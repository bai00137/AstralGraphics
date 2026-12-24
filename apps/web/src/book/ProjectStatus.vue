<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { Editor } from '@astral/editor'
import { useBook } from './book'
import { isDesktop } from './document-files'
import type { RecoveryState } from './autosave'

const props = defineProps<{ editing: boolean; state: RecoveryState; busy?: boolean }>()
const desktop = isDesktop()
const emit = defineEmits<{ loaded: []; save: [] }>()
const book = useBook()
const dialog = useTemplateRef('details')
const labels = {
  loading: '读取中',
  ready: '自动保存开启',
  pending: '保存中…',
  saved: '已存本机',
  restored: '已恢复工程',
  error: '请手动保存',
  conflict: '保存冲突',
}
const summary = computed(() => {
  if (props.state === 'conflict')
    return desktop
      ? '本机有另一份工程。为避免覆盖，已暂停自动保存。请先保存当前工程，再重启应用查看本机副本。'
      : '本机有另一份工程。为避免覆盖，已暂停自动保存。请先下载当前工程，再刷新页面查看本机副本。'
  if (props.state === 'error')
    return desktop
      ? '无法读写本机副本。请手动保存工程文件，避免退出应用后丢失修改。'
      : '无法读写本机副本。请下载工程文件保存本次修改，避免关闭页面后丢失。'
  if (desktop)
    return '应用在本机保留最近一次自动保存的工程，下次启动时恢复。清理应用数据会删除副本。'
  return '浏览器在本机保留最近一次自动保存的工程，下次打开时恢复。清理浏览器数据会删除副本。'
})
function save() {
  dialog.value?.close()
  emit('save')
}
function reset() {
  if (
    !globalThis.confirm(
      '新建工程将重置全部图版并清空撤销历史，自动保存时会替换本机恢复副本。请先保存需要保留的工程。继续吗？',
    )
  )
    return
  book.restore(new Editor(book.drafts.map((d) => d.id)).project)
  dialog.value?.close()
  emit('loaded')
}
</script>
<template>
  <Teleport defer :to="editing ? '#studio-recovery' : '#atlas-recovery'">
    <button
      id="recovery"
      :data-state="state"
      aria-haspopup="dialog"
      title="工程与自动保存"
      @click="dialog?.showModal()"
    >
      {{ labels[state] }}
    </button>
  </Teleport>
  <dialog ref="details" id="project-details" aria-labelledby="project-heading">
    <div class="bar">
      <h2 id="project-heading">工程与自动保存</h2>
      <button @click="dialog?.close()">关闭 ×</button>
    </div>
    <p class="record">{{ labels[state] }} / {{ book.drafts.length }} 幅图版</p>
    <p>{{ summary }}</p>
    <p>.astralgraphics 文件保留所有图版、图层及选中项。撤销历史只在当前会话有效。</p>
    <div class="actions">
      <button :disabled="state === 'loading' || busy" id="new-project" @click="reset">
        新建工程
      </button>
      <button :disabled="state === 'loading' || busy" class="ink" @click="save">
        {{ desktop ? '保存工程…' : '下载工程 ↓' }}
      </button>
    </div>
  </dialog>
</template>
<style scoped>
#recovery {
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  font: 12px var(--body);
  color: var(--blue);
}
#recovery:before {
  content: '';
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
}
#recovery:is([data-state='error'], [data-state='conflict']) {
  color: #b34b25;
}
.dark #recovery:is([data-state='error'], [data-state='conflict']) {
  color: #ffb590;
}
#recovery:hover {
  text-decoration: underline;
}
#project-details h2 {
  font: 22px var(--title);
  margin: 0;
}
.record {
  border-top: 1px solid var(--line);
  padding-top: 16px;
  color: var(--blue);
}
.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 24px;
}
</style>
