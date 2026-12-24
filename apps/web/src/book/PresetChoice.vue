<script setup lang="ts">
/* global IntersectionObserver */
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import type { ParameterFile } from '@astral/exporters'
import { presetPreview } from './preset-preview'
import { presentation } from './catalog-meta'
import { useBook } from './book'

const props = defineProps<{
  file: ParameterFile
  label: string
  builtin?: boolean
  defer?: boolean
}>()
const emit = defineEmits<{ picked: [] }>()
const book = useBook()
const color = computed(() =>
  props.builtin ? book.active.file.frame.color : props.file.frame.color,
)
const current = computed(() => {
  const active = book.currentFile
  const { generatorId, seed, parameters } = props.file
  return (
    active.generatorId === generatorId &&
    active.seed === seed &&
    active.frame.color === color.value &&
    Object.entries(parameters).every(([key, n]) => active.parameters[key] === n)
  )
})

const summary = computed(() =>
  presentation(props.file.generatorId).presetSummary(props.file.parameters),
)

const image = useTemplateRef('image')
const visible = ref(false)
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!props.defer || !globalThis.IntersectionObserver) {
    visible.value = true
    return
  }
  observer = new globalThis.IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting) {
        visible.value = true
        observer?.disconnect()
      }
    },
    { root: image.value!.closest('#library'), rootMargin: '160px 0px' },
  )
  observer.observe(image.value!)
})
onUnmounted(() => observer?.disconnect())
const preview = computed(() =>
  !props.defer || visible.value ? presetPreview(props.file, color.value) : undefined,
)
function apply() {
  if (!current.value) {
    const file = props.file
    book.apply(props.builtin ? { ...file, frame: book.active.file.frame } : file)
  }
  emit('picked')
}
</script>

<template>
  <button class="item choice" :aria-current="current" :disabled="book.active.locked" @click="apply">
    <img ref="image" :src="preview" alt="" width="54" height="54" loading="lazy" />
    <span
      >{{ label }}<small>{{ summary }}</small></span
    >
  </button>
</template>

<style scoped>
.choice {
  min-width: 0;
  padding: 5px 2px;
  gap: 7px;
}
.choice[aria-current='true'] {
  background: var(--wash);
  box-shadow: inset 2px 0 var(--blue);
  color: var(--blue);
}
.choice img {
  flex: none;
}
.choice small {
  display: block;
  color: var(--muted);
  font: 11px/1.5 var(--data);
  margin-top: 3px;
}
</style>
