<script setup lang="ts">
import StreamShader from './StreamShader.vue'
import { full } from './motion'
/* global SVGGElement, ChildNode */
import { computed, type Directive } from 'vue'
import type { ParameterFile } from '@astral/exporters'
import { createLayerPreview } from './layer-preview'
const props = defineProps<{ file: ParameterFile; active: boolean; preview: boolean }>()
const render = createLayerPreview()
const art = computed(() => render(props.file, props.active))
// Keep the detached nodes only for the last active preview. A reversal can
// skip SVG reparsing as well as the underlying geometry computation.
let previous: { markup: string; nodes: ChildNode[] } | undefined
const vShapes: Directive<SVGGElement, string> = {
  mounted(el, { value }) {
    el.innerHTML = value
  },
  updated(el, { value, oldValue }) {
    if (!props.active) previous = undefined
    if (value === oldValue) return
    const hit = previous?.markup === value ? previous.nodes : undefined
    previous =
      props.active && oldValue && el.childElementCount <= 2500 && oldValue.length <= 512 * 1024
        ? { markup: oldValue, nodes: Array.from(el.childNodes) }
        : undefined
    if (hit) el.replaceChildren(...hit)
    else el.innerHTML = value
  },
}
</script>
<template>
  <!-- Only the renderer formats this markup from validated numbers and hex colors. -->
  <g
    :data-generator="file.generatorId"
    :data-count="file.parameters.count"
    :data-active="active"
    :opacity="art.geometry.opacity"
    v-shapes="art.markup"
  />
  <foreignObject
    v-if="preview && active && full && file.generatorId === 'streams' && art.geometry.opacity > 0"
    x="-320"
    y="-320"
    width="640"
    height="640"
    pointer-events="none"
  >
    <StreamShader :geometry="art.geometry" :color="file.frame.color" />
  </foreignObject>
</template>
