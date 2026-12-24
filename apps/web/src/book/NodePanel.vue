<script setup lang="ts">
/* global Event, HTMLSelectElement */
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'
import type { ParameterSchema } from '@astral/core'
import { catalog } from '@astral/generators'
import {
  MAX_LINKS,
  isNumericPortType,
  portType,
  renderSceneSvg,
  sampleScene,
  type Link,
  type Port,
} from '@astral/exporters'
import { numberOf, useBook } from './book'
import { fieldName, options } from './field-meta'

const props = defineProps<{ target: string }>()
const emit = defineEmits<{ close: [] }>()
const book = useBook()
const dialog = useTemplateRef('dialog')
const sides = ['from', 'to'] as const
type Side = (typeof sides)[number]
const editing = ref(-1)
const draft = ref<Link>(blank())
const notice = ref('')
const current = computed(() => book.links[editing.value])
function blank(): Link {
  const layer = book.index
  return {
    from: { layer: layer === 0 && book.layers.length > 1 ? 1 : Math.max(0, layer - 1), key: '' },
    to: { layer, key: '' },
    scale: 1,
    offset: 0,
  }
}
function select(index: number) {
  const link = book.links[index]
  editing.value = index
  draft.value = link ? { ...link, from: { ...link.from }, to: { ...link.to } } : blank()
  notice.value = ''
}
onMounted(() => {
  const i = book.links.findIndex(
    ({ to }) => to.layer === book.index && (!props.target || props.target === to.key),
  )
  select(i < 0 && book.links.length ? 0 : i)
  dialog.value?.showModal()
})
async function inspect(index: number) {
  select(index)
  await nextTick()
  dialog.value?.scrollTo(0, 0)
}
function layerName(i: number) {
  const layer = book.layers[i]!
  return (
    numberOf(i) +
    ' · ' +
    catalog.get(layer.file.generatorId)!.name +
    (layer.locked ? ' · 锁定' : '') +
    (layer.visible ? '' : ' · 隐藏')
  )
}
function name({ layer, key }: Port) {
  return key === 'color' ? '图形颜色' : fieldName(book.layers[layer]!.file.generatorId, key)
}
function kind({ layer, key }: Port) {
  if (!key) return ''
  switch (portType(book.layers[layer]!, key)) {
    case 'integer':
      return '整数'
    case 'number':
      return '数值'
    case 'color':
      return '颜色'
    default:
      return '选项'
  }
}
function numeric(port: Port) {
  return !!port.key && isNumericPortType(portType(book.layers[port.layer]!, port.key))
}
function ports(side: Side) {
  const { layer } = draft.value[side]
  return [...Object.keys(book.layers[layer]!.file.parameters), 'color'].map((key) => ({
    layer,
    key,
  }))
}
const rows = computed(() => ({ from: ports('from'), to: ports('to') }))
function changeLayer(side: Side, event: Event) {
  draft.value[side] = { layer: Number((event.target as HTMLSelectElement).value), key: '' }
  notice.value = ''
}
function pick(side: Side, port: Port) {
  draft.value[side] = port
  if (!numeric(port)) {
    draft.value.scale = 1
    draft.value.offset = 0
  }
  notice.value = ''
}
const complete = computed(() => !!(draft.value.from.key && draft.value.to.key))
const transform = computed(() => numeric(draft.value.from) && numeric(draft.value.to))
const locked = computed(() => current.value && book.layers[current.value.to.layer]!.locked)
const proposal = computed(() => {
  if (!complete.value) return {}
  try {
    return { links: book.previewLink(draft.value, editing.value < 0 ? undefined : editing.value) }
  } catch (error) {
    return { problem: error instanceof Error ? error.message : '连接无效' }
  }
})
const unchanged = computed(() => {
  const link = current.value
  return (
    !!link &&
    sides.every(
      (side) =>
        link[side].layer === draft.value[side].layer && link[side].key === draft.value[side].key,
    ) &&
    link.scale === draft.value.scale &&
    link.offset === draft.value.offset
  )
})
const sampled = computed(() =>
  proposal.value.links
    ? sampleScene({ ...book.draft.scene, links: proposal.value.links }, book.frame)
    : book.sampled,
)
const preview = computed(() => {
  if (!book.layers.some((l) => l.visible)) return ''
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(renderSceneSvg(sampled.value, book.layers[0]!.file.frame))
  )
})
function read({ layer, key }: Port) {
  const file = sampled.value.layers[layer]!.file
  if (key === 'color') return file.frame.color
  const n = file.parameters[key]!
  const schema: ParameterSchema = catalog.get(file.generatorId)!.parameters
  const min = schema[key]!.min
  return options[key]?.[n - min] ?? String(+n.toFixed(3))
}
const rowHeight = 36
const graphHeight = computed(
  () => rowHeight * Math.max(rows.value.from.length, rows.value.to.length),
)
function path(link: Link) {
  const y = (side: Side) =>
    rowHeight * (0.5 + rows.value[side].findIndex((p) => p.key === link[side].key))
  const a = y('from'),
    b = y('to')
  return 'M0 ' + a + ' C55 ' + a + ' 45 ' + b + ' 100 ' + b
}
const wires = computed(() =>
  book.links.flatMap((link, i) =>
    i !== editing.value && sides.every((side) => link[side].layer === draft.value[side].layer)
      ? [{ i, d: path(link) }]
      : [],
  ),
)
function commit() {
  if (!proposal.value.links) return
  const i = editing.value
  if (i < 0) book.connect(draft.value)
  else book.updateLink(i, draft.value)
  select(i < 0 ? book.links.length - 1 : i)
  notice.value = i < 0 ? '已连接' : '已更新'
}
function disconnect() {
  book.disconnect(editing.value)
  select(-1)
  notice.value = '已断开，已恢复原参数和轨道'
}
</script>

<template>
  <dialog id="node-editor" ref="dialog" aria-labelledby="node-title" @close="emit('close')">
    <div class="bar">
      <h2 id="node-title">参数节点</h2>
      <span class="ap-meta">{{ book.links.length }} / {{ MAX_LINKS }}</span>
      <div class="space"></div>
      <button id="new-link" @click="select(-1)">＋ 新连接</button>
      <button id="close-nodes" class="outline" @click="dialog?.close()">关闭</button>
    </div>
    <div class="layout">
      <div class="patch">
        <div class="columns heads">
          <label v-for="side in sides" :key="side">
            {{ side === 'from' ? '输出 · 来源图层' : '输入 · 目标图层' }}
            <select
              :id="side + '-layer'"
              :value="draft[side].layer"
              @change="changeLayer(side, $event)"
            >
              <option v-for="(_, i) in book.layers" :key="i" :value="i">{{ layerName(i) }}</option>
            </select>
          </label>
        </div>
        <div class="columns ports">
          <div v-for="side in sides" :key="side" :class="side">
            <button
              v-for="p in rows[side]"
              :key="p.key"
              :style="{ height: rowHeight + 'px' }"
              :data-port="side + '-' + p.key"
              :title="name(p) + ' · ' + kind(p) + ' · ' + read(p)"
              :aria-pressed="draft[side].key === p.key"
              @click="pick(side, p)"
            >
              <span>{{ name(p) }}</span>
              <small>{{ read(p) }}</small>
              <i
                :class="{
                  used: book.links.some((l) => l[side].layer === p.layer && l[side].key === p.key),
                }"
              ></i>
            </button>
          </div>
          <svg
            :viewBox="'0 0 100 ' + graphHeight"
            :height="graphHeight"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path v-for="w in wires" :key="w.i" :d="w.d" @click="select(w.i)" />
            <path
              v-if="complete"
              :d="path(draft)"
              class="active"
              :class="{ invalid: proposal.problem }"
            />
          </svg>
        </div>
        <div class="formula" @input="notice = ''">
          <template v-if="transform">
            <label
              >倍率 ×<input
                id="node-scale"
                v-model.number="draft.scale"
                type="number"
                step="any"
                min="-100"
                max="100"
            /></label>
            <label
              >偏移 ＋<input
                id="node-offset"
                v-model.number="draft.offset"
                type="number"
                step="any"
                min="-10000"
                max="10000"
            /></label>
          </template>
          <span v-else>颜色与同类选项可直接连接</span>
        </div>
        <small>按参数原值计算，半径和位置的 1 单位对应面板 2.5 px。结果限制在目标范围内。</small>
        <div class="actions">
          <button v-if="current" id="disconnect" :disabled="locked" @click="disconnect">
            断开
          </button>
          <button id="connect" class="ink" :disabled="!proposal.links || unchanged" @click="commit">
            {{ current ? '更新连接' : '连接' }}
          </button>
          <span id="node-status" role="status" :class="{ invalid: proposal.problem }">
            {{
              proposal.problem ||
              notice ||
              (complete ? kind(draft.from) + ' → ' + kind(draft.to) : '各选一个输出与输入参数')
            }}
          </span>
        </div>
      </div>
      <div class="summary">
        <div class="bar">
          <h3>{{ proposal.links && !unchanged ? '连接预览 · 尚未应用' : '当前画面' }}</h3>
          <span class="ap-meta">F {{ book.frame }}</span>
        </div>
        <div class="proof">
          <img v-if="preview" :src="preview" alt="当前帧合成预览" /><span v-else
            >所有图层已隐藏</span
          >
        </div>
        <h3>图版连接</h3>
        <div class="links">
          <button
            v-for="(l, i) in book.links"
            :key="i"
            :data-link="i"
            :aria-pressed="editing === i"
            @click="inspect(i)"
          >
            <span>{{ numberOf(l.from.layer) }} {{ name(l.from) }}</span> →
            <span>{{ numberOf(l.to.layer) }} {{ name(l.to) }}</span>
          </button>
          <small v-if="!book.links.length"
            >例如，将同一层的水平偏移连接到垂直偏移，沿对角线移动图形。</small
          >
        </div>
        <small>先计算关键帧，再传值。每个输入只能接收一个来源，断开后恢复原值和动画。</small>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
#node-editor {
  width: min(970px, 96vw);
  max-height: 94dvh;
  padding: 20px 26px;
}
#node-editor > .bar {
  position: sticky;
  top: -1px;
  z-index: 2;
  background: var(--pane);
  box-shadow: 0 -20px var(--pane);
}
#node-title {
  font-size: 23px;
}
#new-link {
  color: var(--blue);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 32%;
  gap: 26px;
  border-top: 1px solid var(--line);
  margin-top: 14px;
}
.columns {
  display: grid;
  grid-template-columns: 41% 18% 41%;
}
.columns > :nth-child(2) {
  grid-column: 3;
}
#node-editor .heads label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-content: stretch;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
  margin: 14px 0 8px;
}
.heads select {
  width: 100%;
  font-size: 14px;
  color: var(--ink);
  height: 36px;
}
.ports {
  background: radial-gradient(var(--line) 0.7px, transparent 0.8px) center / 12px 12px;
  overflow: hidden;
  align-items: start;
}
.ports div {
  background: var(--paper);
  box-shadow: inset 0 0 0 1px var(--line);
}
.ports button,
.links button {
  width: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
  padding: 0 14px;
  text-align: left;
}
.ports button:hover,
.links button:hover {
  background: var(--wash);
}
.ports button[aria-pressed='true'],
.links button[aria-pressed='true'] {
  box-shadow: none;
  background: var(--blue);
  color: var(--pane);
}
.ports button[aria-pressed='true'] small {
  color: inherit;
}
.ports button:focus-visible,
.links button:focus-visible {
  outline-offset: -3px;
  outline-color: var(--ink);
}
.ports i {
  position: absolute;
  right: -5px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid var(--blue);
  background: var(--pane);
  z-index: 1;
}
.ports i.used,
.ports button[aria-pressed='true'] i {
  background: var(--blue);
  box-shadow: 0 0 0 2px var(--pane);
}
.to i {
  left: -5px;
}
.ports svg {
  grid-column: 2;
  grid-row: 1;
  width: 100%;
}
path {
  fill: none;
  stroke: var(--muted);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  cursor: pointer;
}
path:hover,
path.active {
  stroke: var(--blue);
  stroke-width: 3;
}
path.active {
  pointer-events: none;
}
path.invalid {
  stroke: currentColor;
  stroke-dasharray: 4;
}
.invalid {
  color: #bf521f;
}
.dark .invalid {
  color: #ffb18e;
}
.formula,
.actions {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 48px;
  flex-wrap: wrap;
}
.actions {
  margin-top: 8px;
}
#node-status {
  flex: 1;
  min-width: 88px;
  font-size: 13px;
}
#node-editor .formula label {
  gap: 6px;
}
small,
.ports small {
  font: 12px/1.6 var(--body);
  color: var(--muted);
}
.ports small {
  font-family: var(--data);
}
.summary {
  border-left: 1px solid var(--line);
  padding-left: 24px;
  min-width: 0;
}
.summary h3 {
  margin: 16px 0 10px;
  color: var(--ink);
}
.proof {
  display: grid;
  place-items: center;
  background: var(--paper);
  border: 1px solid var(--line);
  min-height: 90px;
}
#node-editor img {
  height: min(28vh, 254px);
  padding: 10px;
}
.links {
  max-height: 24dvh;
  overflow: auto;
  margin-bottom: 12px;
}
.links button {
  padding: 10px 6px;
  font-size: 13px;
}
@media (max-width: 760px) {
  #node-editor {
    padding: 14px;
  }
  .layout {
    display: block;
  }
  .summary {
    padding: 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  #node-title {
    font-size: 18px;
  }
  .bar,
  .formula,
  .actions {
    gap: 6px;
  }
  #close-nodes {
    padding: 6px 9px;
  }
  #node-editor .heads select {
    font-size: 12px;
    padding: 1px;
  }
  #node-editor .formula input {
    width: 68px;
  }
  #node-editor .formula label {
    font-size: 12px;
  }
  .ports button {
    display: grid;
    align-content: center;
    justify-content: start;
    padding: 0 9px;
    font-size: 12px;
  }
  .ports small {
    line-height: 1.15;
    font-size: 11px;
  }
}
@media (max-width: 370px) {
  .bar > .ap-meta {
    display: none;
  }
}
</style>
