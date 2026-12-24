/* global AudioBuffer,AudioBufferSourceNode,AudioContext */
import { computed, ref } from 'vue'

const notes = { on: [660], enter: [440, 660], back: [660, 440], save: [660, 880] }
type Cue = 'turn' | keyof typeof notes
const Audio =
  globalThis.AudioContext ??
  (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
export const supported = !!Audio
export const sound = ref(false)
const failed = ref(false)
export const soundHint = computed(() => {
  if (!supported) return '浏览器不支持音效'
  if (failed.value) return '音效启动失败，点击重试'
  return sound.value ? '关闭音效' : '开启音效'
})
try {
  sound.value = supported && globalThis.localStorage.getItem('ag-web-sound') === 'on'
} catch {
  // Storage may be blocked for local files. The default is silent.
}
const clips = new Map<Cue, AudioBuffer>()
let context: AudioContext | undefined
let current: AudioBufferSourceNode | undefined
let revision = 0

// Two overlapping strokes of filtered noise suggest a page lifting and settling.
function paper(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const clip = ctx.createBuffer(1, Math.ceil(rate * 0.16), rate)
  const data = clip.getChannelData(0)
  let fast = 0
  let slow = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / data.length
    const noise = 2 * Math.random() - 1
    fast += (noise - fast) * (1 - Math.exp((-15000 + 8000 * t) / rate))
    slow += (noise - slow) * (1 - Math.exp(-3600 / rate))
    const lift = Math.sin(Math.PI * Math.min(1, t / 0.65))
    const settle = Math.sin(Math.PI * Math.max(0, (t - 0.4) / 0.6))
    data[i] = (fast - slow) * (0.16 * lift ** 2 + 0.11 * settle ** 2)
  }
  return clip
}

function chime(ctx: AudioContext, frequencies: number[]) {
  const rate = ctx.sampleRate
  const gap = 0.065
  const duration = 0.14
  const length = duration + gap * (frequencies.length - 1)
  const clip = ctx.createBuffer(1, Math.ceil(rate * length), rate)
  const data = clip.getChannelData(0)
  frequencies.forEach((frequency, index) => {
    const offset = Math.floor(index * gap * rate)
    for (let i = 0; i < rate * duration; i++) {
      const t = i / rate
      const envelope = Math.min(1, t / 0.006) * (1 - t / duration) ** 4
      const phase = 2 * Math.PI * frequency * t
      const amplitude = Math.sin(phase) + 0.12 * Math.sin(2 * phase)
      data[offset + i] = data[offset + i]! + 0.065 * envelope * amplitude
    }
  })
  return clip
}

function interrupt() {
  current?.stop()
  current?.disconnect()
  current = undefined
}

function setSound(enabled: boolean) {
  revision++
  sound.value = enabled
  if (!enabled) interrupt()
  try {
    globalThis.localStorage.setItem('ag-web-sound', enabled ? 'on' : 'off')
  } catch {
    // Session only.
  }
}

export function toggleSound() {
  failed.value = false
  setSound(!sound.value)
  if (sound.value) void cue('on')
}

export async function cue(kind: Cue) {
  if (!sound.value || !Audio) return
  const request = ++revision
  try {
    if (!context || context.state === 'closed') context = new Audio()
    if (context.state !== 'running') await context.resume()
    if (request !== revision) return
    if (context.state !== 'running') throw new Error('Audio context unavailable')
    let clip = clips.get(kind)
    if (!clip) {
      clip = kind === 'turn' ? paper(context) : chime(context, notes[kind])
      clips.set(kind, clip)
    }
    interrupt()
    const source = context.createBufferSource()
    source.buffer = clip
    source.connect(context.destination)
    source.onended = () => {
      source.disconnect()
      if (current === source) current = undefined
    }
    source.start()
    current = source
  } catch {
    if (request !== revision) return
    failed.value = true
    setSound(false)
  }
}

export function closeAudio() {
  revision++
  interrupt()
  if (context && context.state !== 'closed') void context.close()
  context = undefined
  clips.clear()
}
