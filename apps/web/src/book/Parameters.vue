<script setup lang="ts">
/* global Event, MouseEvent, HTMLInputElement, HTMLSelectElement, HTMLElement, HTMLDetailsElement */
import { computed, onBeforeUnmount } from 'vue'
import type { ParameterSchema } from '@astral/core'
import { catalog } from '@astral/generators'
import { fieldName, labels, options } from './field-meta'
import { useBook } from './book'
import { full, play } from './motion'

defineOptions({ name: 'BookParameters' })
const emit = defineEmits<{ preset: []; nodes: [key: string] }>()
const book = useBook()
const file = computed(() => book.currentFile)
const locked = computed(() => book.active.locked)
const driven = computed(() => {
  const index = book.index
  return new Set(book.links.filter(({ to }) => to.layer === index).map(({ to }) => to.key))
})
const tracks = computed(() => book.active.keys)
const generatorId = computed(() => file.value.generatorId)
const schema = computed<ParameterSchema>(() => ({
  ...catalog.get(generatorId.value)!.parameters,
  seed: { min: 0, max: 0xffffffff, integer: true, default: 1024 },
}))
const shared = new Set([
  'count',
  'radius',
  'angle',
  'growth',
  'x',
  'y',
  'weight',
  'opacity',
  'seed',
  'jitter',
])
const groups = computed(() => [
  {
    title: '排列',
    keys: [
      'count',
      'radius',
      'angle',
      ...Object.keys(schema.value).filter((key) => !shared.has(key)),
      'growth',
    ],
    open: true,
  },
  { title: '位置', keys: ['x', 'y'], open: false },
  { title: '外观', keys: ['weight', 'opacity'], open: true },
  { title: '变化', keys: ['seed', 'jitter'], open: false },
])
const fields = computed(() =>
  groups.value.map((group) => ({
    ...group,
    controls: group.keys
      .filter((k) => Object.hasOwn(schema.value, k))
      .map((key) => {
        const rule = schema.value[key]!
        const [, unit, step] = labels[key]!
        const factor = ['radius', 'x', 'y'].includes(key) ? 2.5 : 1
        const title = fieldName(generatorId.value, key)
        return {
          key,
          options: options[key],
          title,
          unit,
          step,
          factor,
          initial: rule.default,
          min: rule.min * factor,
          max: rule.max * factor,
        }
      }),
  })),
)
type Field = (typeof fields.value)[number]['controls'][number]
function display(field: Field) {
  const n = field.key === 'seed' ? file.value.seed : file.value.parameters[field.key]!
  return +(n * field.factor).toFixed(3)
}

function choose(event: Event, field: Field) {
  book.edit(field.key, Number((event.target as HTMLSelectElement).value))
}
function update(event: Event, field: Field) {
  const input = event.target as HTMLInputElement
  const n = input.valueAsNumber
  if (!Number.isFinite(n) || n < field.min || n > field.max || input.validity.stepMismatch) return
  book.edit(field.key, n / field.factor, true)
}
// A pointer can emit several range inputs between paints. Commit the last
// value before ending the undo group, even if the tab is about to be hidden.
let drag: HTMLInputElement | undefined
let pending: (() => void) | undefined
let ticket = 0
function flushRange() {
  if (ticket) globalThis.cancelAnimationFrame(ticket)
  ticket = 0
  const commit = pending
  pending = undefined
  commit?.()
}
function range(event: Event, field: Field) {
  const input = event.target as HTMLInputElement
  if (drag !== input) return update(event, field)
  const value = input.valueAsNumber / field.factor
  const layer = book.active,
    frame = book.frame
  pending = () => {
    if (layer === book.active && frame === book.frame && !book.active.locked)
      book.edit(field.key, value, true)
  }
  if (!ticket) ticket = globalThis.requestAnimationFrame(flushRange)
}
function endRange() {
  flushRange()
  drag = undefined
  book.endEdit()
}
onBeforeUnmount(() => {
  if (ticket) globalThis.cancelAnimationFrame(ticket)
})
function finish(event: Event, field: Field) {
  const input = event.target as HTMLInputElement
  const n = input.valueAsNumber
  if (event.type === 'change' && Number.isFinite(n) && !input.validity.valid) {
    const clamped = Math.max(field.min, Math.min(n, field.max))
    const rounded = +(Math.round(clamped / field.step) * field.step).toFixed(3)
    book.edit(field.key, rounded / field.factor, true)
  }
  input.value = String(display(field))
  book.endEdit()
}
function roll() {
  book.edit('seed', globalThis.crypto.getRandomValues(new Uint32Array(1))[0]!)
}
function toggle(event: MouseEvent) {
  if (!full.value) return
  const el = (event.currentTarget as HTMLElement).parentElement as HTMLDetailsElement
  event.preventDefault()
  if (el.getAnimations().length) return
  const start = el.offsetHeight
  const opening = !el.open
  el.open = opening
  const end = el.offsetHeight
  el.open = true
  const animation = play(
    el,
    [
      { height: start + 'px', overflow: 'hidden' },
      { height: end + 'px', overflow: 'hidden' },
    ],
    240,
  )
  const finish = () => {
    el.open = opening
  }
  if (animation) animation.finished.then(finish, finish)
  else finish()
}
</script>

<template>
  <div class="bar">
    <h2>参数设置</h2>
    <button id="reset" :disabled="locked" @click="book.reset()">↺ 重置</button>
  </div>
  <div id="params">
    <details v-for="group in fields" :key="group.title" :open="group.open">
      <summary @click="toggle">{{ group.title }}</summary>
      <label v-if="group.title === '外观'"
        >图形颜色<span id="colorCode">{{ file.frame.color }}</span>
        <input
          type="color"
          data-key="color"
          :value="file.frame.color"
          :disabled="locked || driven.has('color')"
          @input="book.edit('color', ($event.target as HTMLInputElement).value, true)"
          @change="book.endEdit()"
        />
      </label>
      <button
        v-if="group.title === '外观' && driven.has('color')"
        class="driven"
        data-driven="color"
        @click="emit('nodes', 'color')"
      >
        ↗ 图形颜色由节点控制
      </button>
      <template v-for="field in group.controls" :key="field.key">
        <div class="field">
          <button
            v-if="driven.has(field.key)"
            class="key-toggle driven"
            :data-driven="field.key"
            :title="field.title + '由节点控制，查看连接'"
            :aria-label="'查看' + field.title + '节点'"
            @click="emit('nodes', field.key)"
          >
            ↗
          </button>
          <button
            v-else-if="field.key !== 'seed'"
            class="key-toggle"
            :data-keyframe="field.key"
            :disabled="locked"
            :aria-label="field.title + '关键帧'"
            :title="field.title + ' · 添加或移除当前帧的关键帧'"
            :class="{ tracked: tracks?.some((k) => k.key === field.key) }"
            :aria-pressed="!!tracks?.some((k) => k.key === field.key && k.frame === book.frame)"
            @click="book.toggleTrack(field.key)"
          >
            ◇
          </button>
          <button
            :data-default="field.key"
            title="恢复默认值"
            :disabled="locked || driven.has(field.key)"
            @click="book.edit(field.key, field.initial)"
          >
            {{ field.title }} ↺
          </button>
          <div class="space"></div>
          <button
            v-if="field.key === 'seed'"
            id="dice"
            title="随机种子"
            :disabled="locked || driven.has(field.key)"
            @click="roll"
          >
            ⚄
          </button>
          <select
            v-if="field.options"
            :data-key="field.key"
            :aria-label="field.title"
            :value="display(field)"
            :disabled="locked || driven.has(field.key)"
            @change="choose($event, field)"
          >
            <option v-for="(name, i) in field.options" :key="name" :value="i + field.min">
              {{ name }}
            </option>
          </select>
          <input
            v-else
            type="number"
            :data-key="field.key"
            :aria-label="field.title"
            :min="field.min"
            :max="field.max"
            :step="field.step"
            :value="display(field)"
            :disabled="locked || driven.has(field.key)"
            @input="update($event, field)"
            @change="finish($event, field)"
            @blur="finish($event, field)"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @dblclick="($event.target as HTMLInputElement).select()"
          />
          <small>{{ field.unit }}</small>
        </div>
        <input
          v-if="!field.options"
          type="range"
          :data-key="field.key"
          :aria-label="field.title"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          :value="display(field)"
          :disabled="locked || driven.has(field.key)"
          @pointerdown="drag = $event.currentTarget as HTMLInputElement"
          @input="range($event, field)"
          @change="endRange"
          @pointerup="endRange"
          @pointercancel="endRange"
          @blur="endRange"
        />
      </template>
    </details>
  </div>
  <button id="preset" class="outline" @click="emit('preset')">保存预设 ＋</button>
</template>

<style scoped>
input[type='number'][data-key='seed'] {
  width: 119px;
}

.field .key-toggle {
  width: 20px;
  min-width: 20px;
  font: 20px/24px var(--body);
  color: var(--muted);
  text-align: center;
}
.driven,
.field .key-toggle.driven,
.field .key-toggle.tracked,
.field .key-toggle:hover {
  color: var(--blue);
}
.field .key-toggle[aria-pressed='true'] {
  font-size: 0;
}
.field .key-toggle[aria-pressed='true']::after {
  content: '◆';
  font: 16px/24px var(--body);
}
</style>
