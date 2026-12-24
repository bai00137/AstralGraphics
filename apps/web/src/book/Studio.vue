<script setup lang="ts">
/* global KeyboardEvent, SVGSVGElement, HTMLElement */
import { computed, ref, watch, nextTick, onMounted, onUnmounted, useTemplateRef } from 'vue'
import { plates } from './catalog-meta'
import { numberOf, provideBook } from './book'
import * as motion from './motion'
import { useSurface } from './surface'
import Preferences from './Preferences.vue'
import Library from './Library.vue'
import Parameters from './Parameters.vue'
import NodePanel from './NodePanel.vue'
import TimelinePanel from './TimelinePanel.vue'
import Artwork from './Artwork.vue'
import { useAutosave } from './autosave'
import ProjectStatus from './ProjectStatus.vue'
import Files from './Files.vue'
import { isDesktop } from './document-files'
import './press.css'
import './studio.css'
import './motion.css'

defineOptions({ name: 'BookStudio' })
const book = provideBook()
const desktop = isDesktop()
const nodeTarget = ref<string>()
const recovery = useAutosave(book, loaded)
const art = useTemplateRef('art'),
  board = useTemplateRef('board')
const directory = useTemplateRef('directory')
const files = useTemplateRef('files'),
  library = useTemplateRef('library')
const editing = ref(false),
  mode = ref(0),
  bg = ref(0)
const left = ref(true),
  right = ref(true)
const previous = ref<[boolean, boolean]>()
const doc = globalThis.document
const narrow = globalThis.matchMedia('(max-width:960px)')
const { events, wheel, hand, space, zoom, fit, scale, transform, cancel } = useSurface(book, step)
const plate = computed(() => plates[book.plate]!)
const active = computed(() => plates.find((p) => p.id === book.active.file.generatorId)!)
const params = computed(() => book.currentFile.parameters)
const caption = computed(() =>
  plate.value === active.value ? plate.value.name : plate.value.name + ' · ' + active.value.name,
)
const note = computed(() =>
  mode.value === 1
    ? '数量 ' +
      params.value.count +
      '，半径 ' +
      +(params.value.radius! * 2.5).toFixed(2) +
      ' px，旋转 ' +
      params.value.angle +
      '°。拖动改变半径，滚轮调整数量。'
    : active.value.note,
)
const status = computed(
  () =>
    book.message ||
    (book.active.locked
      ? '图层已锁定'
      : !book.active.visible
        ? '图层已隐藏'
        : mode.value === 1
          ? '拖动圆心、圆周与方形手柄 · Shift 吸附'
          : '空格平移 · 滚轮缩放 · Tab 专注'),
)
const frame = computed(() => book.layers[0]!.file.frame)
const bounds = computed(() => {
  if (mode.value !== 2) return '-320 -320 640 640'
  const { width, height, scale } = frame.value
  const w = width / scale,
    h = height / scale
  return [-w / 2, -h / 2, w, h].join(' ')
})
let timer: ReturnType<typeof globalThis.setTimeout>, themeTimer: typeof timer
watch(
  () => book.message,
  (value) => {
    globalThis.clearTimeout(timer)
    if (value) timer = globalThis.setTimeout(() => book.info(''), 3500)
  },
)

function step(dir: number) {
  void browse((book.plate + dir + plates.length) % plates.length, dir)
}
function scrollDirectory(direction: number) {
  const strip = directory.value
  if (strip)
    strip.scrollBy({
      left: direction * strip.clientWidth,
      behavior: motion.full.value ? 'smooth' : 'instant',
    })
}
function revealPlate() {
  const strip = directory.value
  const button = strip?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (!strip || !button || strip.scrollWidth <= strip.clientWidth) return
  const left = button.offsetLeft
  if (left < strip.scrollLeft || left + button.offsetWidth > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = left - (strip.clientWidth - button.offsetWidth) / 2
}
async function browse(index: number, dir = Math.sign(index - book.plate)) {
  if (editing.value || index === book.plate || !art.value) return
  cancel()
  motion.stop()
  const old = art.value.cloneNode(motion.full.value) as SVGSVGElement
  book.browse(index)
  book.remember()
  await nextTick()
  if (!editing.value && book.plate === index) {
    revealPlate()
    motion.turn(old, dir)
  }
}
function previewTimeline() {
  mode.value = 2
  closeDrawers()
}
function loaded() {
  cancel()
  motion.stop()
  fit()
  closeDrawers()
  void nextTick(revealPlate)
}
// A pending import or recovery can replace the layer set under an open dialog.
watch(
  () => book.layers,
  () => {
    nodeTarget.value = undefined
  },
)
watch(editing, (value) => {
  if (!value) void nextTick(revealPlate)
})
function changeMode(index: number) {
  if (mode.value !== index)
    void motion.view(index, () => {
      mode.value = index
    })
}
function layout() {
  previous.value = undefined
  left.value = right.value = !narrow.matches
  fit()
}
function shift(entering: boolean) {
  cancel()
  book.endEdit()
  void motion.shift(entering, () => {
    editing.value = entering
    if (entering) {
      layout()
      book.remember()
    } else if (mode.value === 2) mode.value = 0
    globalThis.scrollTo(0, 0)
  })
}
function closeDrawers() {
  if (narrow.matches) left.value = right.value = false
}
function picked() {
  closeDrawers()
  motion.fade(board.value)
}
async function panels(l: boolean, r: boolean) {
  const el = board.value
  if (!el) return
  motion.stop()
  const before = motion.rect(el)
  const sides = () => [...doc.querySelectorAll<HTMLElement>('#workspace > aside:not([hidden])')]
  const orig = sides()
  const leaving = motion.full.value
    ? orig.filter((side) => (side.id === 'left' ? !l : !r)).map(motion.overlay)
    : []
  left.value = l
  right.value = r
  await nextTick()
  if (!editing.value) {
    leaving.forEach((side) => side.remove())
    return
  }
  if (!motion.full.value) {
    motion.fade(el)
    return
  }
  const after = motion.rect(el)
  motion.play(el, [{ translate: before.x - after.x + 'px 0' }, { translate: '0 0' }], 320)
  for (const side of [...leaving, ...sides().filter((s) => !orig.includes(s))]) {
    const frames = [
      { translate: (motion.rect(side).x < 20 ? '-' : '') + '100% 0', opacity: 0 },
      { translate: '0 0', opacity: 1 },
    ]
    const out = leaving.includes(side)
    const animation = motion.play(side, out ? frames.reverse() : frames, 320)
    if (out) {
      const remove = () => side.remove()
      if (animation) animation.finished.then(remove, remove)
      else remove()
    }
  }
}
function togglePanel(side: 'left' | 'right') {
  previous.value = undefined
  if (side === 'left') void panels(!left.value, !narrow.matches && right.value)
  else void panels(!narrow.matches && left.value, !right.value)
}
function focus() {
  if (previous.value) {
    void panels(...previous.value)
    previous.value = undefined
  } else {
    previous.value = [left.value, right.value]
    void panels(false, false)
  }
}
function theme() {
  if (motion.full.value) doc.body.classList.add('theme-shift')
  doc.body.classList.toggle('dark')
  globalThis.clearTimeout(themeTimer)
  themeTimer = globalThis.setTimeout(() => doc.body.classList.remove('theme-shift'), 360)
}
function preset() {
  library.value?.savePreset()
  if (narrow.matches) void panels(true, false)
}
function keydown(e: KeyboardEvent) {
  if (doc.querySelector('dialog[open]') || e.isComposing) return
  const target = e.target as HTMLElement
  if (editing.value && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (e.repeat || files.value?.busy) return
    if (recovery.value === 'loading') return book.info('正在读取本机工程，请稍后保存')
    if (target.matches('input[type=number]')) target.blur()
    void files.value?.save()
    return
  }
  if (target.matches('input,select,textarea,[contenteditable]')) return
  if (!editing.value) {
    if (!e.altKey && !e.ctrlKey && !e.metaKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      step(e.key === 'ArrowRight' ? 1 : -1)
    }
    return
  }
  if (e.key === 'Escape') {
    if (previous.value) focus()
    else closeDrawers()
  }
  if (e.key === 'Tab' && !e.shiftKey && (target === doc.body || e.target === board.value)) {
    e.preventDefault()
    focus()
    doc.getElementById('focus')?.focus()
  }
  if (e.code === 'Space' && (target === doc.body || e.target === board.value)) {
    e.preventDefault()
    space.value = true
  }
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase()
    if (['z', 'y'].includes(key)) {
      e.preventDefault()
      if (key === 'y' || e.shiftKey) book.redo()
      else book.undo()
    }
  }
}
function keyup(e: KeyboardEvent) {
  if (e.code === 'Space') space.value = false
}
onMounted(() => {
  doc.body.classList.add('ap')
  doc.addEventListener('keydown', keydown)
  doc.addEventListener('keyup', keyup)
  globalThis.addEventListener('blur', cancel)
  globalThis.addEventListener('resize', revealPlate)
  narrow.addEventListener('change', layout)
})
onUnmounted(() => {
  motion.stop()
  globalThis.clearTimeout(timer)
  globalThis.clearTimeout(themeTimer)
  doc.body.classList.remove('ap', 'dark', 'theme-shift')
  doc.removeEventListener('keydown', keydown)
  doc.removeEventListener('keyup', keyup)
  globalThis.removeEventListener('blur', cancel)
  globalThis.removeEventListener('resize', revealPlate)
  narrow.removeEventListener('change', layout)
})
</script>
<template>
  <div id="atlas" class="ap-folio" :hidden="editing">
    <header class="ap-bar">
      <strong><b>✳</b>AstralGraphics</strong>
      <span class="ap-meta">图形手记 / Generative Studies</span>
      <div class="preferences">
        <Preferences atlas />
        <button
          id="inspect"
          class="ap-outline"
          :aria-pressed="mode === 1"
          @click="changeMode(mode === 1 ? 0 : 1)"
        >
          构造线
        </button>
      </div>
    </header>
    <main class="ap-spread">
      <section class="ap-lead">
        <div id="folio" class="ap-meta">Plate {{ numberOf(book.plate) }} / {{ active.en }}</div>
        <h1 lang="en"><i>The </i><em>Graphic</em> <span>Atlas</span></h1>
        <div aria-live="polite">
          <h2 id="name">{{ caption }}</h2>
          <p id="note">{{ note }}</p>
        </div>
        <div id="atlas-recovery"></div>
        <p v-if="desktop && !editing && book.message" role="status">{{ book.message }}</p>
      </section>
      <figure
        id="art"
        class="ap-art"
        title="拖动改变半径，滚轮调整数量"
        v-on="events"
        @wheel.prevent="wheel"
      >
        <svg ref="art" viewBox="-370 -320 740 640" :aria-label="caption" role="img">
          <Artwork v-if="!editing" :mode="mode" />
        </svg>
      </figure>
      <div class="ap-controls">
        <button id="start" class="ap-action" @click="shift(true)">开始设计 <span>⟶</span></button>
        <div class="pager">
          <button id="prev" aria-keyshortcuts="ArrowLeft" @click="step(-1)">← 上一图版</button>
          <span id="count">{{ numberOf(book.plate) }} / {{ numberOf(plates.length - 1) }}</span>
          <button id="next" aria-keyshortcuts="ArrowRight" @click="step(1)">下一图版 →</button>
        </div>
      </div>
    </main>
    <nav class="ap-nav" aria-label="图版">
      <button class="rail" aria-label="向前滚动图版目录" @click="scrollDirectory(-1)">‹</button>
      <div id="plates" ref="directory">
        <button
          v-for="(item, i) in plates"
          :key="item.id"
          :data-plate="item.id"
          :aria-pressed="book.plate === i"
          @click="browse(i)"
        >
          <span>{{ numberOf(i) }}</span>{{ item.name }}
        </button>
      </div>
      <button class="rail" aria-label="向后滚动图版目录" @click="scrollDirectory(1)">›</button>
    </nav>
  </div>
  <div id="studio" :hidden="!editing">
    <header class="top">
      <strong><b>✳</b>AstralGraphics</strong>
      <button id="back" @click="shift(false)">← 图录</button>
      <button
        id="undo"
        title="撤销 Ctrl Z"
        :disabled="!book.draft.past.length"
        @click="book.undo()"
      >
        ↶
      </button>
      <button
        id="redo"
        title="重做 Ctrl Y"
        :disabled="!book.draft.future.length"
        @click="book.redo()"
      >
        ↷
      </button>
      <div class="space"></div>
      <button id="theme" title="切换界面明暗" @click="theme">◐</button>
      <button
        id="load"
        :disabled="files?.busy"
        title="打开工程、图版或单层参数 JSON"
        @click="files?.open()"
      >
        打开
      </button>
      <button
        id="save"
        :disabled="recovery === 'loading' || files?.busy"
        :title="(desktop ? '保存' : '下载') + '全部图版的 .astralgraphics 工程 Ctrl S'"
        @click="files?.save()"
      >
        保存
      </button>
      <button id="output" class="ink" :disabled="files?.busy" @click="files?.show()">导出 ↗</button>
    </header>
    <div id="workspace">
      <aside id="left" :hidden="!left"><Library ref="library" @picked="picked" /></aside>
      <main id="stage">
        <div class="bar">
          <div id="caption">
            <small>{{ numberOf(book.plate) }}</small>{{ active.name }}<i>{{ active.en }}</i>
          </div>
          <div id="modes" class="tabs">
            <button
              v-for="(label, i) in ['印刷态', '构造态', '纯净态']"
              :key="i"
              :aria-pressed="mode === i"
              @click="changeMode(i)"
            >
              {{ label }}
            </button>
          </div>
        </div>
        <div id="viewport" v-on="events" @wheel.prevent="wheel" @pointerdown="closeDrawers">
          <svg
            id="board"
            ref="board"
            :viewBox="bounds"
            aria-label="设计画布"
            tabindex="-1"
            :class="{ check: bg === 1 }"
            :style="{
              transform,
              width:
                mode === 2
                  ? 'min(100cqw, ' + (100 * frame.width) / frame.height + 'cqh)'
                  : undefined,
              height:
                mode === 2
                  ? 'min(100cqh, ' + (100 * frame.height) / frame.width + 'cqw)'
                  : undefined,
              backgroundColor: ['transparent', 'transparent', '#fff', '#191d23'][bg],
            }"
          >
            <Artwork v-if="editing" :mode="mode" />
          </svg>
        </div>
        <TimelinePanel v-if="editing" @preview="previewTimeline" />
        <div class="bar tools">
          <button id="tree" :aria-pressed="left" @click="togglePanel('left')">☰ 目录</button>
          <button id="hand" title="空格拖动画布" :aria-pressed="hand" @click="hand = !hand">
            平移
          </button>
          <button
            id="nodes"
            :class="{ linked: book.links.length }"
            title="连接图层参数"
            @click="nodeTarget = ''"
          >
            节点<span v-if="book.links.length"> {{ book.links.length }}</span>
          </button>
          <div class="space"></div>
          <button id="minus" @click="scale(1 / 1.2)">−</button>
          <button id="fit" title="适应画布" @click="fit">{{ Math.round(zoom * 100) }}%</button>
          <button id="plus" @click="scale(1.2)">＋</button>
          <div class="space"></div>
          <button id="focus" :aria-pressed="!!previous" @click="focus">
            {{ previous ? '退出专注' : '专注' }}
          </button>
          <button id="panel" :aria-pressed="right" @click="togglePanel('right')">参数 ☷</button>
        </div>
      </main>
      <aside id="right" :hidden="!right">
        <Parameters @nodes="nodeTarget = $event" @preset="preset" />
      </aside>
    </div>
    <footer>
      <Preferences />
      <span id="status" :class="{ notice: book.message }" role="status" :title="status">{{
        status
      }}</span>
      <div class="space"></div>
      <div id="studio-recovery"></div>
      <label
        >画布
        <select id="bg" v-model="bg">
          <option v-for="(label, i) in ['纸面', '透明', '浅色', '深色']" :key="i" :value="i">
            {{ label }}
          </option>
        </select></label
      >
      <span>{{ frame.width }} × {{ frame.height }} px</span>
    </footer>
  </div>
  <NodePanel v-if="nodeTarget !== undefined" :target="nodeTarget" @close="nodeTarget = undefined" />
  <Files ref="files" @loaded="loaded" />
  <ProjectStatus
    :state="recovery"
    :editing="editing"
    :busy="files?.busy"
    @loaded="loaded"
    @save="files?.save()"
  />
</template>
