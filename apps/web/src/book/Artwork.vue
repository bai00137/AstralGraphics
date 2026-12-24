<script setup lang="ts">
import { computed } from 'vue'
import { numberOf, useBook } from './book'
import LayerArt from './LayerArt.vue'

defineProps<{ mode: number }>()
defineOptions({ name: 'BookArtwork' })
const book = useBook()
const scene = computed(() => book.sampled)
const p = computed(() => scene.value.layers[book.index]!.file.parameters)
const radius = computed(() => p.value.radius!)
const ring = Array.from({ length: 321 }, (_, i) => {
  const a = (i / 320) * Math.PI * 2
  const r = 254 + 1.3 * Math.sin(5 * a) + 0.6 * Math.cos(9 * a)
  return (i ? 'L' : 'M') + (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2)
}).join('')
</script>
<template>
  <g v-if="mode === 0" v-memo="[book.plate]" class="decoration">
    <g fill="none" stroke="currentColor" stroke-width=".7" opacity=".38">
      <path
        d="M-318 0H318M0 -302V301M-296 232L298 -234M-205 -247V252M205 -248V260M-298 -197H300M-296 197H301M-296 -36V-214H-89M-307 -203H-158V-67M142 230H297V98M204 216H310"
      />
      <circle r="281" stroke-dasharray="2 6" /><circle r="266" />
    </g>
    <text
      x="-315"
      y="246"
      font-family="Georgia"
      font-size="173"
      letter-spacing="-14"
      fill="none"
      stroke="var(--blue)"
      >{{ numberOf(book.plate) }}</text
    >
    <defs
      ><pattern
        id="paperdots"
        width="5"
        height="5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(22)"
        ><circle cx="2" cy="2" r="1.1" fill="var(--blue)" /></pattern
    ></defs>
    <circle r="185" cx="38" cy="34" fill="url(#paperdots)" opacity=".65" />
    <g fill="none" stroke="var(--blue)">
      <path :d="ring" stroke-width="1.5" /><path
        :d="ring"
        opacity=".5"
        transform="translate(2 -1)"
      />
      <path
        v-for="i in 120"
        :key="i"
        :transform="'rotate(' + 3 * i + ')'"
        :d="'M0 -254v' + (i % 10 ? (i % 5 ? 5 : 11) : 19)"
        :stroke-width="i % 10 ? 1 : 2.8"
      />
    </g>
    <text x="248" y="-221" font-size="14" font-family="Consolas" fill="var(--blue)"
      >FIG. {{ numberOf(book.plate) }}</text
    >
  </g>
  <g :opacity="mode === 1 ? 0.5 : 1" stroke-miterlimit="4">
    <template v-for="(layer, i) in scene.layers" :key="i">
      <LayerArt
        v-if="layer.visible"
        :file="layer.file"
        :active="i === book.index"
        :preview="mode === 0"
      />
    </template>
  </g>
  <g
    v-if="mode === 1 && book.active.visible"
    class="guides"
    :transform="'translate(' + p.x + ' ' + p.y + ')'"
    fill="none"
    stroke="var(--blue)"
    stroke-width="1.3"
  >
    <path d="M-320 0H320M0 -320V320" opacity=".42" />
    <g :transform="'rotate(' + p.angle + ')'">
      <circle :r="radius" stroke-dasharray="4 4" /><path
        :d="'M0 0H' + radius + 'M0 0V-' + radius"
      />
      <g fill="var(--pane)"
        ><circle :cx="radius" r="6" /><rect x="-6" :y="-radius - 6" width="12" height="12" /><circle
          r="6"
      /></g>
      <g v-if="!book.active.locked" fill="transparent" stroke="none"
        ><circle data-drag="r" :cx="radius" r="18" /><circle
          data-drag="angle"
          :cy="-radius"
          r="18" /><circle data-drag="xy" r="20"
      /></g>
    </g>
    <text x="10" y="-12" fill="var(--blue)" stroke="none" font-size="14" font-family="Consolas"
      >R {{ +(radius * 2.5).toFixed(2) }} px · {{ p.angle }}°</text
    >
  </g>
</template>
