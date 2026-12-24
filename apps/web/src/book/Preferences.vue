<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { level, reduced, connectMotion } from './motion'
import { sound, supported, toggleSound, soundHint, closeAudio } from './sound'

defineOptions({ name: 'BookPreferences' })
const props = defineProps<{ atlas?: boolean }>()
if (props.atlas) {
  let disconnect: (() => void) | undefined
  onMounted(() => {
    disconnect = connectMotion()
  })
  onUnmounted(() => {
    disconnect?.()
    closeAudio()
  })
}
</script>

<template>
  <button
    class="sound-toggle"
    aria-label="界面音效"
    :aria-pressed="sound"
    :disabled="!supported"
    :title="soundHint"
    @click="toggleSound"
  >
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    >
      <path d="M3 9h4l5-4v14l-5-4H3Z" />
      <path class="silent" d="m16 10 5 5m0-5-5 5" />
      <path class="audible" d="M16 9q3 3 0 6m3-9q6 6 0 12" />
    </svg>
  </button>
  <small v-if="atlas" id="motionHint">{{ reduced ? '系统减少动态' : '' }}</small>
  <select
    v-model="level"
    class="motion-picker"
    aria-label="动效强度"
    :disabled="reduced"
    :title="reduced ? '系统已开启减少动态' : '动效强度'"
  >
    <option value="full">完整动效</option>
    <option value="light">轻量动效</option>
    <option value="off">关闭动效</option>
  </select>
</template>
