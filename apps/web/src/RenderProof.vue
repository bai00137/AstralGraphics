<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { catalog } from '@astral/generators'
import { renderCanvas, renderSvg } from '@astral/renderer'
import { createParameterFile, type ParameterFile } from '@astral/exporters'
import ExportBar from './ExportBar.vue'

const plates = [...catalog.values()]
const current = ref(createParameterFile('radial-array', {}, 1024))
const canvas = ref<Parameters<typeof renderCanvas>[0]>()
const plugin = computed(() => catalog.get(current.value.generatorId)!)
const geometry = computed(() => plugin.value.run(current.value.parameters, current.value.seed))
const frame = computed(() => current.value.frame)
const sizes = [
  { width: 640, height: 640, scale: 1 },
  { width: 640, height: 400, scale: 0.65 },
]
const sizeIndex = computed({
  get: () =>
    sizes.findIndex(
      ({ width, height, scale }) =>
        frame.value.width === width && frame.value.height === height && frame.value.scale === scale,
    ),
  set: (index: number) => {
    const size = sizes[index]
    if (size) current.value.frame = { ...frame.value, ...size }
  },
})
const drafts = new Map<string, ParameterFile>()
function load(next: ParameterFile) {
  drafts.set(current.value.generatorId, current.value)
  current.value = next
}
function select(id: string) {
  if (id === current.value.generatorId) return
  const { parameters, seed } = current.value
  const saved = drafts.get(id)
  load(
    createParameterFile(
      id,
      { ...saved?.parameters, opacity: parameters.opacity },
      saved?.seed ?? seed,
      frame.value,
    ),
  )
}
const svg = computed(
  () =>
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(renderSvg(geometry.value, frame.value)),
)
watchEffect(() => {
  if (canvas.value) renderCanvas(canvas.value, geometry.value, frame.value)
})
</script>

<template>
  <main class="proof">
    <header>
      <strong><b>✳</b> AstralGraphics</strong><span>RENDER &amp; EXPORT / 01</span>
    </header>
    <section>
      <h1>渲染与导出</h1>
      <label
        >不透明度
        <input
          v-model.number="current.parameters.opacity"
          type="range"
          step="any"
          min="0"
          max="100"
        /><output>{{ Number(current.parameters.opacity?.toFixed(2)) }}%</output></label
      >
      <select v-model="sizeIndex" aria-label="画幅">
        <option v-for="(size, i) in sizes" :key="i" :value="i">
          {{ size.width }} × {{ size.height }}
        </option>
        <option v-if="sizeIndex === -1" :value="-1">
          {{ frame.width }} × {{ frame.height }}（导入）
        </option>
      </select>
    </section>
    <nav aria-label="生成器">
      <button
        v-for="(item, i) in plates"
        :key="item.id"
        :data-generator="item.id"
        :aria-pressed="item.id === current.generatorId"
        @click="select(item.id)"
      >
        <small>{{ String(i + 1).padStart(2, '0') }}</small>{{ item.name }}
      </button>
    </nav>
    <ExportBar :file="current" @load="load" />
    <div class="pair">
      <figure>
        <figcaption>SVG <span>矢量</span></figcaption>
        <img :src="svg" :alt="plugin.name + ' SVG'" />
      </figure>
      <figure>
        <figcaption>Canvas 2D <span>像素</span></figcaption>
        <canvas ref="canvas" role="img" :aria-label="plugin.name + ' Canvas'"></canvas>
      </figure>
    </div>
    <footer>
      <span>{{ plugin.name }} / {{ geometry.shapes.length }} 个图元</span
      ><span>种子 {{ current.seed }} · 缩放 {{ +(frame.scale * 100).toFixed(3) }}%</span>
    </footer>
  </main>
</template>

<style scoped>
:global(body:has(.proof)) {
  margin: 0;
  background: #eff1ef;
  color: #22282b;
}
.proof {
  --ink: #3a5bc2;
  --rule: 1px solid #22282b38;
  margin: auto;
  width: min(1150px, 92%);
  font:
    15px/1.5 'Microsoft YaHei UI',
    sans-serif;
}
header,
section,
nav,
label,
figcaption,
footer {
  display: flex;
  align-items: center;
}
header,
figcaption,
footer {
  justify-content: space-between;
}
header {
  padding: 16px 0;
  border-bottom: 1px solid;
}
strong,
figcaption {
  font:
    24px Georgia,
    serif;
  letter-spacing: -0.04em;
}
b,
small,
output {
  color: var(--ink);
}
span,
small,
output {
  font:
    13px Consolas,
    monospace;
  letter-spacing: 0.04em;
}
span {
  color: #526069;
}
section {
  gap: 20px;
  flex-wrap: wrap;
  margin: 16px 0;
}
h1 {
  font:
    normal 38px SimSun,
    serif;
  margin: 0 auto 0 0;
}
label {
  gap: 8px;
}
output {
  min-width: 4ch;
  text-align: right;
}
input {
  accent-color: var(--ink);
}
button,
select {
  font: inherit;
  cursor: pointer;
  background: transparent;
  color: inherit;
  padding: 8px;
  border: var(--rule);
}
nav {
  border-block: var(--rule);
  display: grid;
  grid-template-columns: repeat(9, minmax(0, 1fr));
}
@media (max-width: 1200px) {
  nav {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  nav small {
    display: block;
    margin: 0;
  }
}
button {
  flex: 1;
  border: none;
  min-height: 48px;
}
small {
  margin-right: 12px;
}
button:hover,
button[aria-pressed='true'] {
  color: var(--ink);
  box-shadow: inset 0 -2px;
  background: #3a5bc20a;
}
.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}
figure {
  min-width: 0;
  margin: 0;
}
figcaption {
  margin: 12px 0;
}
canvas,
img {
  display: block;
  width: 100%;
  object-fit: contain;
  max-height: 80vh;
  background:
    radial-gradient(#bec5ca70 0.8px, transparent 1px) center / 16px 16px,
    #fafbf9;
}
footer {
  margin: 16px 0;
  padding: 14px 0;
  border-top: var(--rule);
}
@media (max-width: 720px) {
  nav {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .pair {
    grid-template-columns: 1fr;
    gap: 0;
  }
  h1 {
    width: 100%;
    font-size: 30px;
  }
  section {
    margin: 14px 0;
    gap: 12px;
    justify-content: space-between;
  }
  input {
    width: 22vw;
  }
  small {
    display: block;
    margin: 0;
  }
  button {
    padding: 6px 0;
    font-size: 13px;
  }
  strong {
    font-size: 20px;
  }
  span {
    font-size: 11px;
  }
  label,
  select {
    font-size: 13px;
  }
}
</style>
