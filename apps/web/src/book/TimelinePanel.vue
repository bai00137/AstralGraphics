<script setup lang="ts">
/* global Event, HTMLInputElement, HTMLSelectElement, Element, PointerEvent, HTMLDivElement */
import { computed, onMounted, onUnmounted, ref, watch, useTemplateRef } from 'vue'
import { isDiscrete, type Keyframe, type Timeline } from '@astral/exporters'
import { useBook } from './book'
import { fieldName } from './field-meta'
import { stop } from './motion'

const book = useBook()
const emit = defineEmits<{ preview: [] }>()
const playing = ref(false)
const last = computed(() => book.timeline.frames - 1)
const keys = computed(() => book.active.keys ?? [])
const tracks = computed(() => Object.keys(book.active.file.parameters))
const selected = computed(() => keys.value.filter((k) => k.key === book.track))
const segment = computed(
  () => selected.value.filter((k) => k.frame <= book.frame).sort((a, b) => b.frame - a.frame)[0],
)
const current = computed(() => selected.value.find((k) => k.frame === book.frame))
const marks = computed(() =>
  [...new Set((book.expanded ? selected.value : keys.value).map((k) => k.frame))].sort(
    (a, b) => a - b,
  ),
)
const driven = computed(() => book.isDriven(book.track))
const title = computed(() => fieldName(book.active.file.generatorId, book.track))
watch(
  [() => book.draft, () => book.index, () => book.active.file.generatorId],
  () => {
    if (!tracks.value.includes(book.track) || (!selected.value.length && keys.value.length))
      book.track = keys.value[0]?.key ?? 'radius'
  },
  { immediate: true },
)
const clipboard = ref<{ generator: string; key: Keyframe }>()
const canPaste = computed(
  () =>
    clipboard.value?.generator === book.active.file.generatorId &&
    clipboard.value.key.key === book.track &&
    !current.value &&
    !book.active.locked &&
    !driven.value,
)
function copyKey() {
  if (!current.value) return
  clipboard.value = { generator: book.active.file.generatorId, key: { ...current.value } }
  book.info('已复制' + title.value + '关键帧，移到空帧可粘贴')
}
function pasteKey() {
  if (!canPaste.value || !clipboard.value) return
  try {
    book.pasteKey(clipboard.value.key)
  } catch (error) {
    book.info(error instanceof Error ? error.message : '无法粘贴关键帧')
  }
}

const firstFrame = ref(0)
const endFrame = ref(last.value)
const zoom = ref(1)
const windowScale = computed(() => (book.expanded ? zoom.value : 1))
const viewport = useTemplateRef<HTMLDivElement>('viewport')
function resetRange() {
  firstFrame.value = 0
  endFrame.value = last.value
}
watch([() => book.draft, last], resetRange)
function changeRange(event: Event, first: boolean) {
  const input = event.target as HTMLInputElement
  const value = input.valueAsNumber
  if (input.validity.valid && Number.isInteger(value)) {
    if (first) firstFrame.value = value
    else endFrame.value = value
  } else book.info('预览区间需在时间轴内，且起点小于终点')
  input.value = String(first ? firstFrame.value : endFrame.value)
}
watch(
  [windowScale, () => book.frame, last],
  () => {
    const el = viewport.value
    if (!el || windowScale.value === 1) return
    const x = 8 + ((el.scrollWidth - 16) * book.frame) / last.value
    if (x < el.scrollLeft + 8 || x > el.scrollLeft + el.clientWidth - 8)
      el.scrollLeft = x - el.clientWidth / 2
  },
  { flush: 'post' },
)

const drag = ref<{ id: number; from: number; to: number; x: number; width: number }>()
let suppressClick = false
function startDrag(event: PointerEvent, from: number) {
  suppressClick = false
  if (!book.expanded || book.active.locked || driven.value || event.button !== 0 || drag.value)
    return
  const el = event.currentTarget as Element
  el.setPointerCapture(event.pointerId)
  drag.value = {
    id: event.pointerId,
    from,
    to: from,
    x: event.clientX,
    width: el.parentElement!.getBoundingClientRect().width,
  }
}
function updateDrag(event: PointerEvent) {
  const d = drag.value
  if (!d || d.id !== event.pointerId) return
  const dx = event.clientX - d.x
  d.to = Math.min(
    last.value,
    Math.max(0, d.from + (Math.abs(dx) < 4 ? 0 : Math.round((dx * last.value) / d.width))),
  )
}
function drop(event: PointerEvent) {
  updateDrag(event)
  const d = drag.value
  if (!d || d.id !== event.pointerId) return
  drag.value = undefined
  if (d.from === d.to) return
  suppressClick = true
  try {
    book.moveKey(book.track, d.from, d.to)
  } catch (error) {
    book.info(error instanceof Error ? error.message : '无法移动关键帧')
  }
}
function cancelDrag() {
  drag.value = undefined
}
watch([() => book.draft.scene, () => book.track, windowScale], cancelDrag)
let raf = 0
function pause() {
  globalThis.cancelAnimationFrame(raf)
  playing.value = false
}
function seek(frame: number) {
  pause()
  stop()
  book.seek(Math.min(last.value, Math.max(0, Math.round(frame))))
}
function play() {
  if (playing.value) return pause()
  stop()
  if (!book.hasAnimation) {
    book.expanded = true
    book.info('先为可见图层添加关键帧，再移动时间轴调参')
    return
  }
  emit('preview')
  playing.value = true
  const start = globalThis.performance.now()
  const first = firstFrame.value
  const frames = endFrame.value - first + 1
  const origin = book.frame < first || book.frame >= endFrame.value ? 0 : book.frame - first
  const { fps } = book.timeline
  function tick(now: number) {
    const frame = first + ((origin + Math.floor((Math.max(0, now - start) * fps) / 1000)) % frames)
    if (book.frame !== frame) book.seek(frame)
    raf = globalThis.requestAnimationFrame(tick)
  }
  tick(start)
}
function enterFrame(event: Event) {
  const input = event.target as HTMLInputElement
  seek(input.valueAsNumber || 0)
  input.value = String(book.frame)
}
function jump(direction: number) {
  const choices = marks.value.filter((n) => (n - book.frame) * direction > 0)
  seek(direction > 0 ? (choices[0] ?? last.value) : (choices.at(-1) ?? 0))
}
function configure(event: Event, key: keyof Timeline) {
  const el = event.target as HTMLInputElement
  try {
    book.setTimeline({ ...book.timeline, [key]: el.valueAsNumber })
  } catch (error) {
    book.info(error instanceof Error ? error.message : '时间设置无效')
  }
  el.value = String(book.timeline[key])
}
function ease(event: Event) {
  book.setEasing(book.track, (event.target as HTMLSelectElement).value as Keyframe['easing'])
}
function interrupt(e: Event) {
  if (playing.value && !(e.target as Element).closest('#play')) pause()
}
watch(() => book.draft.scene, pause)
const doc = globalThis.document
onMounted(() => {
  globalThis.addEventListener('blur', pause)
  globalThis.addEventListener('blur', cancelDrag)
  doc.addEventListener('focusin', interrupt, true)
  doc.addEventListener('pointerdown', interrupt, true)
  doc.addEventListener('visibilitychange', pause)
})
onUnmounted(() => {
  pause()
  globalThis.removeEventListener('blur', pause)
  globalThis.removeEventListener('blur', cancelDrag)
  doc.removeEventListener('focusin', interrupt, true)
  doc.removeEventListener('pointerdown', interrupt, true)
  doc.removeEventListener('visibilitychange', pause)
})
</script>
<template>
  <section id="timeline" aria-label="时间轴">
    <div class="transport">
      <button
        id="expand-time"
        :aria-expanded="book.expanded"
        @click="book.expanded = !book.expanded"
      >
        时间轴 {{ book.expanded ? '−' : '＋' }}
      </button>
      <button
        id="play"
        :aria-label="playing ? '暂停' : '循环播放'"
        :title="playing ? '暂停' : '在纯净态循环播放'"
        :aria-pressed="playing"
        @click="play"
      >
        {{ playing ? 'Ⅱ' : '▶' }}
      </button>
      <button class="jump" title="上一个关键帧或起点" @click="jump(-1)">‹</button>
      <div ref="viewport" class="viewport">
        <div class="ruler" :style="{ width: windowScale * 100 + '%' }">
          <input
            id="scrub"
            type="range"
            aria-label="当前帧"
            min="0"
            :max="last"
            :value="book.frame"
            @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
          />
          <div class="ticks">
            <button
              v-for="n in marks"
              :key="n"
              :data-frame="n"
              :title="
                '第 ' +
                n +
                ' 帧' +
                (book.expanded && !driven && !book.active.locked ? ' · 拖动移位' : '')
              "
              :aria-current="n === book.frame"
              :style="{ left: (100 * n) / last + '%' }"
              @pointerdown="startDrag($event, n)"
              @pointermove="updateDrag"
              @pointerup="drop"
              @lostpointercapture="cancelDrag"
              @pointercancel="cancelDrag"
              @click="(!$event.detail || !suppressClick) && seek(n)"
            >
              ◆
            </button>
            <span
              v-if="drag && drag.to !== drag.from"
              class="ghost"
              :style="{ left: (100 * drag.to) / last + '%' }"
              >{{ drag.to }}</span
            >
          </div>
        </div>
      </div>
      <button class="jump" title="下一个关键帧或终点" @click="jump(1)">›</button>
      <label class="counter"
        ><input
          id="frame"
          aria-label="跳至帧"
          type="number"
          min="0"
          :max="last"
          :value="book.frame"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @change="enterFrame"
        />
        / {{ last }}</label
      >
    </div>
    <div v-if="book.expanded" class="settings">
      <div class="track">
        <select id="track" v-model="book.track" aria-label="动画参数">
          <option v-for="key in tracks" :key="key" :value="key">
            {{ keys.some((k) => k.key === key) ? '◆ ' : ''
            }}{{ fieldName(book.active.file.generatorId, key) }}
          </option>
        </select>
        <button
          id="toggle-key"
          :aria-pressed="!!current"
          :disabled="driven || book.active.locked"
          @click="book.toggleTrack(book.track)"
        >
          {{ current ? '◆ 移除' : '◇ 添加' }}关键帧
        </button>
        <select
          id="ease"
          aria-label="到下一关键帧的插值"
          :disabled="driven || book.active.locked || !current || isDiscrete(book.track)"
          :value="isDiscrete(book.track) ? 'hold' : (segment?.easing ?? 'linear')"
          @change="ease"
        >
          <option value="linear">线性</option>
          <option value="smooth">缓入缓出</option>
          <option value="hold">保持</option>
        </select>
      </div>
      <div class="timing">
        <label
          >总帧<input
            id="frames"
            type="number"
            min="2"
            max="240"
            :value="book.timeline.frames"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @change="configure($event, 'frames')"
        /></label>
        <label
          >帧率<input
            id="fps"
            type="number"
            min="1"
            max="60"
            :value="book.timeline.fps"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @change="configure($event, 'fps')"
        /></label>
        <span>{{ (book.timeline.frames / book.timeline.fps).toFixed(2) }} s</span>
      </div>
      <div class="key-tools">
        <button id="copy-key" :disabled="!current" @click="copyKey">复制键</button>
        <button id="paste-key" :disabled="!canPaste" @click="pasteKey">粘贴键</button>
        <select id="time-zoom" v-model="zoom" aria-label="时间轴缩放">
          <option v-for="z in [1, 2, 4, 8]" :key="z" :value="z">{{ z }}×</option>
        </select>
      </div>
      <div class="key-tools" title="仅控制预览，导出仍使用完整时间轴">
        <label
          >预览
          <input
            id="loop-start"
            type="number"
            aria-label="预览起点"
            min="0"
            :max="endFrame - 1"
            :value="firstFrame"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @change="changeRange($event, true)"
        /></label>
        <label
          >至
          <input
            id="loop-end"
            type="number"
            aria-label="预览终点"
            :min="firstFrame + 1"
            :max="last"
            :value="endFrame"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @change="changeRange($event, false)"
        /></label>
        <button id="loop-all" @click="resetRange">全段</button>
      </div>
      <small
        >图层 {{ book.index + 1 }} · {{ title }} ·
        {{
          driven
            ? '节点控制中，断开连接后可编辑原轨道。'
            : selected.length
              ? '移动到另一帧后调参，自动记录关键帧。'
              : '先添加关键帧，再移动时间轴调参。'
        }}</small
      >
    </div>
  </section>
</template>
<style scoped>
#timeline {
  position: relative;
  background: var(--pane);
  border-top: 1px solid var(--line);
  font: 13px var(--body);
  padding: 0 16px;
}
.transport,
.track,
.timing,
.settings,
.timing label {
  display: flex;
  align-items: center;
  gap: 10px;
}
.transport {
  height: 52px;
}
button {
  padding: 0;
  min-height: 28px;
  white-space: nowrap;
}
#play {
  width: 28px;
  background: var(--blue);
  color: var(--pane);
}
.jump {
  font: 24px/1 var(--display);
  width: 16px;
}
.viewport {
  flex: 1;
  min-width: 36px;
  overflow-x: auto;
  scrollbar-width: thin;
}
.key-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.key-tools button:not(:disabled) {
  color: var(--blue);
}
.key-tools select {
  padding: 3px;
}
.ghost {
  position: absolute;
  top: -22px;
  transform: translateX(-50%);
  color: var(--pane);
  background: var(--blue);
  pointer-events: none;
}
.ruler {
  position: relative;
  height: 40px;
  min-width: 36px;
}
#scrub {
  cursor: ew-resize;
  display: block;
  height: 26px;
  margin: 0;
}
.ticks {
  position: absolute;
  inset: 24px 8px auto;
  height: 10px;
  background: repeating-linear-gradient(90deg, var(--line) 0 1px, transparent 1px 5%);
  background-size: 100% 5px;
  background-repeat: no-repeat;
}
.ticks button {
  touch-action: none;
  position: absolute;
  transform: translateX(-50%);
  min-height: 16px;
  top: -4px;
  color: var(--muted);
  font-size: 15px;
  min-width: 14px;
  line-height: 16px;
}
.ticks button[aria-current='true'],
.ticks button:hover,
#toggle-key[aria-pressed='true'] {
  color: var(--blue);
}
.counter,
.timing span {
  white-space: nowrap;
  font: 12px var(--data);
  color: var(--muted);
}
#timeline input[type='number'] {
  width: 52px;
  padding: 4px;
  color: var(--ink);
}
.settings {
  border-top: 1px solid var(--line);
  padding: 10px 0;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}
.timing label {
  gap: 5px;
}
small {
  flex-basis: 100%;
  font-size: 12px;
  color: var(--muted);
}
@container (max-width:650px) {
  #timeline {
    padding: 0 9px;
  }
  .transport,
  .track,
  .timing {
    gap: 6px;
  }
  .track,
  .timing {
    justify-content: space-between;
    width: 100%;
  }
  #track {
    max-width: 35%;
  }
  #timeline select {
    padding-inline: 2px;
  }
}
@container (max-width:420px) {
  .jump {
    width: 12px;
  }
  .transport {
    gap: 4px;
  }
  #timeline {
    font-size: 12px;
  }
  small {
    font-size: 11px;
  }
}
</style>
