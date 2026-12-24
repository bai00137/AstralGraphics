<script setup lang="ts">
import { computed, ref, watch, useTemplateRef } from 'vue'
import { MAX_FRAME_SIDE } from '@astral/renderer'
import {
  encodeExport,
  MAX_PARAMETER_BYTES,
  PNG_MULTIPLIERS,
  parseParameters,
  type ExportFormat,
  type ParameterFile,
} from '@astral/exporters'

const props = defineProps<{ file: ParameterFile }>()
const emit = defineEmits<{ load: [file: ParameterFile] }>()
const picker = useTemplateRef('picker')
const busy = ref(false)
const error = ref('')
const status = ref('')
const multiplier = ref(1)
const limit = computed(
  () => MAX_FRAME_SIDE / Math.max(props.file.frame.width, props.file.frame.height),
)
watch(limit, () => {
  if (multiplier.value > limit.value) multiplier.value = 1
})

async function load() {
  const input = picker.value
  const file = input?.files?.[0]
  if (!input || !file) return
  input.value = ''
  busy.value = true
  error.value = status.value = ''
  try {
    if (file.size > MAX_PARAMETER_BYTES) throw new RangeError('参数文件不能超过 64 KiB')
    const restored = parseParameters(await file.text())
    emit('load', restored)
    status.value = '已载入 ' + file.name
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法读取参数文件'
  } finally {
    busy.value = false
  }
}

async function save(format: ExportFormat) {
  const { generatorId, seed } = props.file
  const name =
    generatorId + '-' + seed + (format === 'png' ? '@' + multiplier.value + 'x' : '') + '.' + format
  busy.value = true
  error.value = status.value = ''
  try {
    const blob = await encodeExport(props.file, format, multiplier.value)
    const link = globalThis.document.createElement('a')
    link.download = name
    link.href = globalThis.URL.createObjectURL(blob)
    try {
      link.click()
      status.value = '已请求下载 ' + name
    } finally {
      globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(link.href), 30000)
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '导出失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <fieldset :disabled="busy" aria-label="参数文件与图像导出">
    <input ref="picker" type="file" accept=".json,application/json" hidden @change="load" />
    <button @click="picker?.click()">导入 JSON</button>
    <button data-export="json" @click="save('json')">导出 JSON</button>
    <output v-if="!error" aria-live="polite">{{ busy ? '处理中…' : status }}</output>
    <span v-else role="alert">{{ error }}</span>
    <button data-export="svg" @click="save('svg')">导出 SVG</button>
    <div>
      <select v-model="multiplier" aria-label="PNG倍率">
        <option v-for="n of PNG_MULTIPLIERS" :key="n" :value="n" :disabled="n > limit">
          {{ n }}× · {{ file.frame.width * n }} × {{ file.frame.height * n }}
        </option>
      </select>
      <button data-export="png" @click="save('png')">透明 PNG ↓</button>
    </div>
  </fieldset>
</template>
<style scoped>
fieldset {
  margin: 0;
  padding: 14px 0 2px;
  border: 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
button,
select {
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  background: transparent;
  color: inherit;
  padding: 8px 13px;
  border: var(--rule);
  white-space: nowrap;
  min-height: 40px;
}
button:hover,
select:hover {
  color: var(--ink);
  border-color: var(--ink);
}
div {
  display: flex;
}
select {
  font:
    13px Consolas,
    monospace;
  border-right: 0;
}
[data-export='png'] {
  color: white;
  background: var(--ink);
  border-color: var(--ink);
}
[data-export='png']:hover {
  background: #28449e;
}
:disabled {
  cursor: wait;
}
output,
span {
  flex: 1;
  font-size: 13px;
  color: #526069;
  overflow-wrap: anywhere;
  text-align: center;
}
span {
  color: #9c3127;
}
@media (max-width: 980px) {
  fieldset {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  div,
  output,
  span {
    grid-column: 1 / -1;
  }
  output,
  span {
    grid-row: 3;
  }
  output:empty {
    display: none;
  }
  button,
  select {
    font-size: 13px;
    padding: 6px 3px;
  }
  div > * {
    flex: 1;
  }
  select {
    flex: 1.45;
    padding-inline: 8px;
  }
}
</style>
