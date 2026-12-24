<script setup lang="ts">
/* global MouseEvent,Element,File,HTMLImageElement */
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { catalog } from '@astral/generators'
import { renderSvg } from '@astral/renderer'
import { createParameterFile, validateParameterFile } from '@astral/exporters'
import { plates } from './catalog-meta'
import { useBook } from './book'
import { full, play } from './motion'
import { fileMessage, isDesktop, readPreset, writeDocument } from './document-files'
import {
  presetName,
  restorePresets,
  serializePreset,
  uniqueName,
  type PersonalPreset,
} from './preset-library'
import PresetChoice from './PresetChoice.vue'

defineOptions({ name: 'BookLibrary' })
const book = useBook()
const emit = defineEmits<{ picked: [] }>()
const items = useTemplateRef('items')
const search = ref('')
const filter = ref(0)
const activeId = computed(() => book.active.file.generatorId)
const list = computed(() => book.layers.map((layer, i) => ({ layer, i })).reverse())

function read(key: string, legacy?: string): unknown[] {
  try {
    const result = JSON.parse(
      globalThis.localStorage.getItem('ag-web-' + key) ??
        (legacy ? globalThis.localStorage.getItem('ag-web-' + legacy) : null) ??
        '[]',
    )
    if (Array.isArray(result)) return result
  } catch {
    /* Local storage may be unavailable for offline files. */
  }
  return []
}
function write(key: string, data: unknown[]) {
  try {
    globalThis.localStorage.setItem('ag-web-' + key, JSON.stringify(data))
  } catch {
    book.info('浏览器存储不可用，修改仅保留到页面关闭')
  }
}
const favorites = ref(
  read('favorites').filter((v): v is string => typeof v === 'string' && catalog.has(v)),
)
const presets = ref(restorePresets(read('presets-v2', 'presets')))
const presetSearch = ref('')
const onlyFavorites = ref(false)
const editing = ref<number | null>(null)
const draftName = ref('')
const picker = useTemplateRef('picker')
const nameInput = useTemplateRef('nameInput')
const exchanging = ref(false)
const filteredPresets = computed(() => {
  const term = presetSearch.value.trim().toLowerCase()
  return presets.value
    .map((preset, i) => ({ preset, i }))
    .filter(
      ({ preset }) =>
        (!onlyFavorites.value || preset.favorite) &&
        [preset.name, preset.file.generatorId, catalog.get(preset.file.generatorId)?.name]
          .join(' ')
          .toLowerCase()
          .includes(term),
    )
})
const defaults = computed(() => {
  const plugin = catalog.get(activeId.value)!
  return Object.entries(plugin.presets).map(([id, params]) => ({
    id,
    name: plugin.presetNames[id]!,
    file: createParameterFile(plugin.id, params, 1024),
  }))
})
// Only generate icons for rows near the visible library. Keep the 22 small
// URIs for subsequent tab switches and searches.
const icons = new Map<string, string>()
function loadIcon(img: HTMLImageElement, id: string) {
  let uri = icons.get(id)
  if (!uri) {
    const plugin = catalog.get(id)!
    const count = plates.find((item) => item.id === id)?.iconCount ?? 6
    const input = {
      count,
      ...('step' in plugin.parameters ? { step: 20 } : {}),
      ...('weight' in plugin.parameters ? { weight: 10 } : {}),
    }
    const svg = renderSvg(plugin.run(input, 1024), { width: 560, height: 560 })
    uri = 'data:image/svg+xml,' + encodeURIComponent(svg)
    icons.set(id, uri)
  }
  img.src = uri
}
const observer =
  globalThis.IntersectionObserver &&
  new globalThis.IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          const img = entry.target as HTMLImageElement
          observer.unobserve(img)
          if (img.isConnected && img.dataset.icon) loadIcon(img, img.dataset.icon)
        }
    },
    { rootMargin: '60px' },
  )
const vIcon = {
  mounted(img: HTMLImageElement) {
    const id = img.dataset.icon!
    if (!observer || icons.has(id)) loadIcon(img, id)
    else observer.observe(img)
  },
  unmounted(img: HTMLImageElement) {
    observer?.unobserve(img)
  },
}

const groups = computed(() => {
  const q = search.value.trim().toLowerCase()
  const filtered = plates.filter(
    (item) =>
      [item.name, item.en, item.category, item.id].join(' ').toLowerCase().includes(q) &&
      (filter.value !== 1 || favorites.value.includes(item.id)),
  )
  if (filter.value === 2) {
    const ordered = book.recent.flatMap((id) => filtered.filter((p) => p.id === id))
    return ordered.length ? [{ title: '最近使用', entries: ordered }] : []
  }
  return [...new Set(filtered.map((item) => item.category))].map((title) => ({
    title,
    entries: filtered.filter((item) => item.category === title),
  }))
})

function star(id: string, event: MouseEvent) {
  favorites.value = favorites.value.includes(id)
    ? favorites.value.filter((f) => f !== id)
    : [...favorites.value, id]
  write('favorites', favorites.value)
  if (full.value)
    play(event.currentTarget as Element, [{ scale: '1' }, { scale: '1.38' }, { scale: '1' }], 200)
}
async function choose(id: string) {
  const old = items.value?.querySelector('.indicator')?.getBoundingClientRect()
  book.choose(id)
  emit('picked')
  await nextTick()
  const mark = items.value?.querySelector('.indicator')
  if (!old || !mark || !full.value || !mark.getClientRects().length) return
  play(
    mark,
    [{ translate: '0 ' + (old.y - mark.getBoundingClientRect().y) + 'px' }, { translate: '0 0' }],
    220,
  )
}
function add() {
  if (book.add()) book.tab = 0
}
function toggleFavorite(preset: PersonalPreset) {
  preset.favorite = !preset.favorite
  persist()
}
function persist() {
  write('presets-v2', presets.value)
}
function append(preset: PersonalPreset) {
  const i = presets.value.length
  presets.value.push({ ...preset, name: uniqueName(preset.name, presets.value) })
  editing.value = null
  onlyFavorites.value = false
  presetSearch.value = ''
  book.tab = 2
  persist()
  void nextTick(() =>
    globalThis.document
      .querySelector('[data-use="' + i + '"]')
      ?.scrollIntoView({ block: 'nearest' }),
  )
}
function savePreset() {
  const file = validateParameterFile(book.currentFile)
  append({
    file,
    name: catalog.get(file.generatorId)!.name + ' · ' + (presets.value.length + 1),
    favorite: false,
  })
}
function duplicate(preset: PersonalPreset) {
  append({
    file: validateParameterFile(preset.file),
    name: preset.name.slice(0, 35).replace(/[\ud800-\udbff]$/, '') + ' 副本',
    favorite: false,
  })
}
async function rename(i: number) {
  editing.value = i
  draftName.value = presets.value[i]!.name
  await nextTick()
  nameInput.value?.[0]?.select()
}
function accept(i: number) {
  try {
    const name = presetName(draftName.value)
    if (presets.value.some((p, index) => index !== i && p.name === name))
      throw new Error('预设名称已存在')
    presets.value[i]!.name = name
    editing.value = null
    presetSearch.value = ''
    persist()
  } catch (e) {
    book.info(fileMessage(e, '无法重命名'))
  }
}
function removePreset(i: number) {
  editing.value = null
  presets.value.splice(i, 1)
  persist()
}
async function importPreset(file?: File) {
  if (exchanging.value) return
  if (!file && !isDesktop()) {
    picker.value?.click()
    return
  }
  exchanging.value = true
  try {
    const preset = await readPreset(file)
    if (preset) {
      book.info('已导入预设')
      append(preset)
    }
  } catch (e) {
    book.info(fileMessage(e, '导入预设失败'))
  } finally {
    exchanging.value = false
    if (picker.value) picker.value.value = ''
  }
}
async function exportPreset(preset: PersonalPreset) {
  exchanging.value = true
  try {
    const result = await writeDocument(
      'AstralGraphics.agpreset',
      new globalThis.Blob([serializePreset(preset)], { type: 'application/json' }),
    )
    book.info(
      result === 'cancelled'
        ? '已取消保存'
        : result === 'download'
          ? '已请求下载预设'
          : '预设已保存',
    )
  } catch (e) {
    book.info(fileMessage(e, '导出预设失败'))
  } finally {
    exchanging.value = false
  }
}
defineExpose({ savePreset })
</script>

<template>
  <div id="tabs" class="tabs">
    <button
      v-for="(label, i) in ['生成器', '图层', '预设']"
      :key="label"
      :aria-pressed="book.tab === i"
      @click="book.tab = i"
    >
      {{ label }}
    </button>
  </div>
  <div id="library">
    <template v-if="book.tab === 0">
      <input
        id="search"
        v-model="search"
        type="search"
        placeholder="搜索图形…"
        aria-label="搜索图形"
      />
      <div id="filters" class="tabs">
        <button
          v-for="(label, i) in ['全部', '收藏', '最近']"
          :key="label"
          :aria-pressed="filter === i"
          @click="filter = i"
        >
          {{ label }}
        </button>
      </div>
      <div id="items" ref="items">
        <p v-if="!groups.length">暂无图形</p>
        <template v-for="group in groups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <div
            v-for="p in group.entries"
            :key="p.id"
            class="row"
            :class="{ on: activeId === p.id }"
          >
            <span v-if="activeId === p.id" class="indicator"></span>
            <button
              class="item"
              :data-pick="p.id"
              :aria-current="activeId === p.id"
              :disabled="book.active.locked"
              @click="choose(p.id)"
            >
              <img v-icon :data-icon="p.id" alt="" width="35" height="35" />{{ p.name }}
            </button>
            <button
              class="star"
              :data-star="p.id"
              :aria-label="'收藏' + p.name"
              :aria-pressed="favorites.includes(p.id)"
              @click="star(p.id, $event)"
            >
              {{ favorites.includes(p.id) ? '★' : '☆' }}
            </button>
          </div>
        </template>
      </div>
    </template>
    <template v-else-if="book.tab === 1">
      <div class="line">
        <button data-op="new" @click="add">＋ 新建</button>
        <button data-op="copy" :disabled="book.active.locked" @click="book.duplicate(book.index)">
          复制
        </button>
        <button
          data-op="del"
          :disabled="book.active.locked || book.layers.length === 1"
          @click="book.remove(book.index)"
        >
          删除
        </button>
      </div>
      <div v-for="{ layer, i } in list" :key="i" class="row" :class="{ on: i === book.index }">
        <button
          class="item"
          :aria-current="i === book.index"
          :data-layer="i"
          @click="book.select(i)"
        >
          {{ i + 1 }} {{ catalog.get(layer.file.generatorId)?.name
          }}<span v-if="layer.keys?.length" title="含关键帧"> ◆</span>
        </button>
        <button :data-eye="i" @click="book.toggle(i, 'visible')">
          {{ layer.visible ? '隐藏' : '显示' }}
        </button>
        <button :data-lock="i" @click="book.toggle(i, 'locked')">
          {{ layer.locked ? '解锁' : '锁定' }}
        </button>
      </div>
      <div class="line">
        <button
          data-op="up"
          :disabled="book.active.locked || book.layers[book.index + 1]?.locked !== false"
          @click="book.move(book.index, 1)"
        >
          ↑ 上移
        </button>
        <button
          data-op="down"
          :disabled="book.active.locked || book.layers[book.index - 1]?.locked !== false"
          @click="book.move(book.index, -1)"
        >
          ↓ 下移
        </button>
      </div>
    </template>
    <template v-else>
      <h3>{{ catalog.get(activeId)?.name }}预设</h3>
      <div v-for="preset in defaults" :key="preset.id" class="row">
        <PresetChoice
          builtin
          :data-builtin="preset.id"
          :file="preset.file"
          :label="preset.name"
          @picked="emit('picked')"
        />
      </div>
      <div class="personal-head">
        <h3>我的预设</h3>
        <button id="import-preset" :disabled="exchanging" @click="importPreset()">导入预设</button>
        <input
          id="preset-file"
          hidden
          ref="picker"
          type="file"
          accept=".agpreset"
          @change="picker?.files?.[0] && importPreset(picker.files[0])"
        />
      </div>
      <div class="personal-head">
        <input
          id="preset-search"
          type="search"
          placeholder="搜索名称或生成器…"
          aria-label="搜索我的预设"
          v-model="presetSearch"
        />
        <button
          id="preset-favorites"
          :aria-pressed="onlyFavorites"
          @click="onlyFavorites = !onlyFavorites"
        >
          ★ 收藏
        </button>
      </div>
      <p v-if="!presets.length">调整参数后，点击「保存预设」。</p>
      <p v-else-if="!filteredPresets.length">没有匹配的预设</p>
      <div v-for="{ preset, i } in filteredPresets" :key="i" class="personal">
        <div class="row">
          <PresetChoice
            :data-use="i"
            :defer="i >= 4"
            :file="preset.file"
            :label="preset.name"
            @picked="emit('picked')"
          />
          <button
            class="star"
            :data-favorite="i"
            :aria-label="'收藏 ' + preset.name"
            :aria-pressed="preset.favorite"
            @click="toggleFavorite(preset)"
          >
            {{ preset.favorite ? '★' : '☆' }}
          </button>
        </div>
        <form v-if="editing === i" @submit.prevent="accept(i)" @keydown.esc.stop="editing = null">
          <input
            id="preset-name"
            ref="nameInput"
            aria-label="预设名称"
            v-model="draftName"
            maxlength="40"
            required
          />
          <div class="line">
            <button type="submit">确定</button
            ><button type="button" @click="editing = null">取消</button>
          </div>
        </form>
        <div class="line" v-else>
          <button :data-rename="i" @click="rename(i)">重命名</button>
          <button :data-copy-preset="i" @click="duplicate(preset)">复制</button>
          <button :data-export-preset="i" :disabled="exchanging" @click="exportPreset(preset)">
            导出
          </button>
          <button :data-remove="i" :aria-label="'删除 ' + preset.name" @click="removePreset(i)">
            删除
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.personal-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.personal-head button,
.personal .line button {
  font-size: 13px;
  white-space: nowrap;
}
.personal-head input {
  min-width: 0;
}
.personal .row {
  border-bottom: none;
}
.personal {
  border-bottom: 1px solid var(--line);
}
.personal .line {
  justify-content: space-between;
}
.personal-head [aria-pressed='true'],
.personal [aria-pressed='true'] {
  color: var(--blue);
  background: var(--wash);
}

.item img {
  flex: none;
}
.dark .item img {
  filter: brightness(1.7);
}
#library [data-lock],
#library [data-eye],
#library [data-remove] {
  flex: none;
  font-size: 13px;
  padding: 3px;
}
</style>
