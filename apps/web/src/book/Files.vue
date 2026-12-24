<script setup lang="ts">
/* global Blob, AbortController */
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import {
  batchProblem,
  encodeBatch,
  encodeExport,
  encodeAnimation,
  animationProblem,
  encodeScene,
  serializeProject,
  PNG_MULTIPLIERS,
  renderSceneSvg,
} from '@astral/exporters'
import { MAX_FRAME_SIDE } from '@astral/renderer'
import { numberOf, useBook } from './book'
import {
  fileMessage,
  isDesktop,
  openDocument,
  usesChunkedSave,
  writeDocument,
} from './document-files'
import { cue, play } from './motion'

defineOptions({ name: 'BookFiles' })
const book = useBook()
const desktop = isDesktop()
const emit = defineEmits<{ loaded: [] }>()
const dialog = useTemplateRef('dialog')
const projectTransfer = useTemplateRef('projectTransfer')
const picker = useTemplateRef('picker')
const image = useTemplateRef('image')
const width = ref(1600),
  height = ref(1600),
  multiplier = ref(1)
const busy = ref(false),
  opened = ref(false),
  error = ref('')
const format = ref<'SVG' | 'PNG' | 'JSON' | 'PARAMS' | 'APNG' | 'ZIP' | 'BATCH'>('SVG')
const batch = ref({ name: 'AstralGraphics', factors: [1, 2], svg: true })
const bundled = computed(() => format.value === 'BATCH')
const animated = computed(() => format.value === 'APNG' || format.value === 'ZIP')
const progress = ref('')
const controller = shallowRef<AbortController>()
function close() {
  if (controller.value) controller.value.abort()
  else if (!busy.value) dialog.value?.close()
}
const isImage = computed(
  () => bundled.value || animated.value || format.value === 'PNG' || format.value === 'SVG',
)
const size = computed(() => {
  const w = width.value,
    h = height.value
  const base = book.layers[0]!.file.frame
  const scale = w === base.width && h === base.height ? base.scale : Math.min(w, h) / 640
  return { width: w, height: h, scale }
})
const factor = computed(() => (format.value === 'PNG' ? multiplier.value : 1))
const problem = computed(() => {
  if (!isImage.value) return ''
  if (!book.layers.some((l) => l.visible)) return '请先显示至少一个图层'
  if (bundled.value) return batchProblem(size.value, batch.value)
  if (animated.value) return animationProblem(book.draft.scene, size.value)
  return [width.value, height.value].every(
    (v) => Number.isInteger(v) && v >= 1 && v * factor.value <= MAX_FRAME_SIDE,
  )
    ? ''
    : '输出每边应为 1 至 8192 整数像素，请调整尺寸或倍率。'
})
const preview = computed(() => {
  if (!opened.value || !isImage.value || problem.value) return ''
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(renderSceneSvg(book.sampled, size.value))
  )
})
// Start one bounded PNG while the export dialog is being reviewed. Edits
// invalidate it immediately; never queue speculative encodes as users type.
const pngSelected = computed(() => opened.value && format.value === 'PNG')
const pngKey = computed(() => {
  if (!pngSelected.value || problem.value) return ''
  const { width, height } = size.value
  if (width * height * factor.value ** 2 > 2_560_000) return ''
  return JSON.stringify([book.sampled, size.value, factor.value])
})
let prepared: { key: string; result: Promise<Blob | undefined> } | undefined
let encoding = false
watch(pngSelected, (selected) => {
  if (!selected || encoding || busy.value || !pngKey.value) return
  encoding = true
  prepared = {
    key: pngKey.value,
    result: encodeScene(book.sampled, 'png', size.value, factor.value)
      .catch(() => undefined)
      .finally(() => {
        encoding = false
      }),
  }
})
watch(pngKey, (key) => {
  if (prepared?.key !== key) prepared = undefined
})
async function show() {
  if (busy.value || dialog.value?.open) return
  const base = book.layers[0]!.file.frame
  width.value = base.width
  height.value = base.height
  multiplier.value = 1
  error.value = ''
  opened.value = true
  dialog.value?.showModal()
  await nextTick()
  play(
    image.value,
    [
      { opacity: 0, scale: '.8' },
      { opacity: 1, scale: '1' },
    ],
    280,
  )
}
function open() {
  if (busy.value) return
  if (desktop) void load()
  else picker.value?.click()
}
async function load() {
  const input = picker.value
  const file = input?.files?.[0]
  if (input) input.value = ''
  if (busy.value || (!desktop && !file)) return
  busy.value = true
  try {
    const loaded = await openDocument(book, file)
    if (!loaded) return
    if (loaded.project) {
      emit('loaded')
      book.info('已打开工程 ' + loaded.name)
    } else {
      book.info('已将 ' + loaded.name + ' 载入当前图版，可撤销')
    }
    book.remember()
  } catch (e) {
    book.info(fileMessage(e, '无法打开文件'))
  } finally {
    busy.value = false
  }
}

async function save(type: typeof format.value | 'PROJECT' = 'PROJECT') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const name =
    type === 'BATCH' && !desktop
      ? batch.value.name + '.zip'
      : type === 'PROJECT'
        ? 'AstralGraphics.astralgraphics'
        : 'AstralGraphics-' +
          numberOf(book.plate) +
          (type === 'PARAMS'
            ? '-' + book.active.file.generatorId + '.json'
            : '.' + (type === 'BATCH' ? 'zip' : type.toLowerCase()))
  try {
    let blob: Blob
    if (type === 'BATCH') {
      controller.value = new globalThis.AbortController()
      progress.value = '正在打包…'
      blob = await encodeBatch(book.sampled, size.value, batch.value, {
        signal: controller.value.signal,
        onProgress(done, total) {
          progress.value = '正在打包 ' + done + ' / ' + total + ' 项'
        },
      })
      controller.value.signal.throwIfAborted()
      controller.value = undefined
    } else if (type === 'APNG' || type === 'ZIP') {
      const started = globalThis.performance.now()
      controller.value = new globalThis.AbortController()
      progress.value = '正在准备帧…'
      blob = await encodeAnimation(book.draft.scene, type === 'APNG' ? 'apng' : 'zip', size.value, {
        signal: controller.value.signal,
        onTiming:
          globalThis.location.hash === '#profile-export'
            ? (detail) => globalThis.performance.mark('astral-export', { detail })
            : undefined,
        onProgress: (done, total) => {
          const seconds = ((globalThis.performance.now() - started) * (total - done)) / done / 1000
          progress.value =
            '正在生成 ' +
            done +
            ' / ' +
            total +
            ' 帧' +
            (done >= 2 && seconds >= 1 ? ' · 约剩 ' + Math.ceil(seconds) + ' 秒' : '')
        },
      })
      if (controller.value.signal.aborted) throw new Error('已取消导出')
      controller.value = undefined
    } else if (type === 'PROJECT') {
      blob = new globalThis.Blob([serializeProject(book.project)], {
        type: 'application/json;charset=utf-8',
      })
    } else if (type === 'PARAMS') {
      blob = await encodeExport(book.currentFile, 'json')
    } else if (type === 'JSON') {
      blob = await encodeScene(book.draft.scene, 'json', size.value)
    } else if (type === 'SVG') {
      blob = await encodeScene(book.sampled, 'svg', size.value)
    } else {
      const cached = prepared?.key === pngKey.value ? await prepared.result : undefined
      blob = cached ?? (await encodeScene(book.sampled, 'png', size.value, factor.value))
    }
    if (desktop) progress.value = '正在保存…'
    if (usesChunkedSave(blob)) {
      controller.value = new globalThis.AbortController()
      if (type === 'PROJECT') projectTransfer.value?.showModal()
    }
    const result = await writeDocument(name, blob, {
      signal: controller.value?.signal,
      onProgress(written, total) {
        progress.value = '正在保存 ' + Math.floor((written / total) * 100) + '%'
      },
      onCommit() {
        controller.value = undefined
        progress.value = '正在完成保存…'
      },
    })
    if (result === 'cancelled') {
      book.info('已取消保存')
      return
    }
    void cue('save')
    dialog.value?.close()
    if (result === 'download') book.info('已请求下载 ' + name)
    else book.info(type === 'PROJECT' ? '工程已保存' : '文件已导出')
  } catch (e) {
    error.value = controller.value?.signal.aborted
      ? type === 'PROJECT'
        ? '已取消保存'
        : '已取消导出'
      : fileMessage(e, type === 'PROJECT' ? '工程保存失败' : '导出失败，请减小尺寸后再试')
    book.info(error.value)
  } finally {
    controller.value = undefined
    projectTransfer.value?.close()
    progress.value = ''
    busy.value = false
  }
}
defineExpose({ open, show, save, busy })
</script>
<template>
  <input
    v-if="!desktop"
    id="json"
    ref="picker"
    type="file"
    hidden
    accept=".astralgraphics,.json,application/json"
    @change="load"
  />
  <dialog ref="projectTransfer" aria-label="保存工程" @cancel.prevent="close">
    <div class="bar">
      <span role="status">{{ progress }}</span>
      <button :disabled="!controller" @click="close">取消保存</button>
    </div>
  </dialog>
  <dialog
    id="export"
    ref="dialog"
    aria-labelledby="export-title"
    @close="opened = false"
    @cancel.prevent="close"
    @input="error = ''"
  >
    <div class="bar">
      <h2 id="export-title">导出素材</h2>
      <button id="closeExport" :disabled="busy && !controller" @click="close">
        {{ controller ? '取消导出' : '关闭 ×' }}
      </button>
    </div>
    <div v-if="preview" class="check">
      <img id="preview" ref="image" :src="preview" alt="透明背景预览" />
    </div>
    <label
      >文件格式<select id="format" v-model="format" :disabled="busy">
        <option>SVG</option>
        <option>PNG</option>
        <option value="APNG">APNG · 循环动画</option>
        <option value="ZIP">ZIP · PNG 序列</option>
        <option value="BATCH">ZIP · 当前帧多规格</option>
        <option value="JSON">JSON · 当前图版</option>
        <option value="PARAMS">JSON · 当前层参数</option>
      </select></label
    >
    <div v-if="isImage" id="size">
      <label
        >宽度 px<input
          id="width"
          v-model.number="width"
          :disabled="busy"
          type="number"
          min="1"
          :max="MAX_FRAME_SIDE"
      /></label>
      <label
        >高度 px<input
          id="height"
          v-model.number="height"
          :disabled="busy"
          type="number"
          min="1"
          :max="MAX_FRAME_SIDE"
      /></label>
      <label v-if="format === 'PNG'"
        >倍率<select id="scale" v-model="multiplier" :disabled="busy">
          <option v-for="n in PNG_MULTIPLIERS" :key="n" :value="n">{{ n }}×</option>
        </select></label
      >
    </div>
    <fieldset v-if="bundled" id="batch" :disabled="busy">
      <legend>第 {{ book.frame }} 帧 · ZIP 内文件</legend>
      <label>名称<input v-model.trim="batch.name" id="batch-name" maxlength="48" /></label>
      <label v-for="n in PNG_MULTIPLIERS" :key="n"
        ><span
          ><input v-model="batch.factors" type="checkbox" :value="n" :data-batch="n" /> PNG
          {{ n }}×</span
        >{{ width * n }} × {{ height * n }}</label
      >
      <label
        ><span><input v-model="batch.svg" type="checkbox" id="batch-svg" /> SVG</span
        >可编辑矢量</label
      >
    </fieldset>
    <p v-if="error || problem" id="result" role="alert">{{ error || problem }}</p>
    <p v-else-if="bundled" id="result">
      {{ batch.factors.length + Number(batch.svg) }} 项 · 仅可见图层 · 压缩包上限 192 MiB
    </p>
    <p v-else-if="animated" id="result">
      {{ book.timeline.frames }} 帧 · {{ book.timeline.fps }} fps · 总计
      {{ ((width * height * book.timeline.frames) / 1e6).toFixed(1) }} / 160 MP · 单张 RGBA 约
      {{ ((width * height) / 262144).toFixed(1) }} MiB。预览为第 {{ book.frame }} 帧。{{
        book.hasAnimation ? '' : '没有关键帧驱动可见图层，所有帧相同。'
      }}
    </p>
    <p v-else-if="isImage" id="result">
      {{ width * factor }} × {{ height * factor }} px · 第
      {{ book.frame }} 帧，透明背景，仅导出可见图层。
    </p>
    <p v-else id="result">
      {{
        format === 'JSON'
          ? '导出当前图版的图层、选中项、时间轴及节点连接。完整工程请用「保存」。'
          : '保存选中图层在当前帧的参数、种子、颜色和画幅，不含关键帧和节点连接。'
      }}
    </p>
    <button id="download" class="ink" :disabled="busy || !!problem" @click="save(format)">
      {{ progress || (busy ? '生成中…' : desktop ? '保存文件…' : '下载文件 ↓') }}
    </button>
  </dialog>
</template>
<style scoped>
#batch {
  border: 1px solid var(--muted);
  padding: 4px 12px;
}
#batch label {
  display: flex;
  align-items: center;
  margin: 6px 0;
}
#batch input[type='checkbox'] {
  width: 16px;
  height: 16px;
  vertical-align: middle;
  accent-color: var(--blue);
}
#batch-name {
  width: 70%;
  min-width: 0;
}
#export:has(#batch) img {
  height: 16vh;
}
</style>
