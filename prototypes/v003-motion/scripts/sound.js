/* global window */
window.atlasSound = (() => {
  const notes = { on: [660], enter: [440, 660], back: [660, 440], save: [660, 880] }
  const clips = new Map()
  let context, current
  let enabled = false

  // Two overlapping strokes of filtered noise suggest a page lifting and settling.
  function paper() {
    const rate = context.sampleRate
    const clip = context.createBuffer(1, Math.ceil(rate * 0.16), rate)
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

  function chime(frequencies) {
    const rate = context.sampleRate
    const gap = 0.065
    const duration = 0.14
    const length = duration + gap * (frequencies.length - 1)
    const clip = context.createBuffer(1, Math.ceil(rate * length), rate)
    const data = clip.getChannelData(0)
    frequencies.forEach((frequency, index) => {
      const offset = Math.floor(index * gap * rate)
      for (let i = 0; i < rate * duration; i++) {
        const t = i / rate
        const envelope = Math.min(1, t / 0.006) * (1 - t / duration) ** 4
        const phase = 2 * Math.PI * frequency * t
        data[offset + i] += 0.065 * envelope * (Math.sin(phase) + 0.12 * Math.sin(2 * phase))
      }
    })
    return clip
  }

  async function enable() {
    try {
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (!Audio) return false
        context = new Audio()
      }
      enabled = true
      if (context.state !== 'running') await context.resume()
      return enabled && context.state === 'running'
    } catch {
      enabled = false
      return false
    }
  }

  function stop() {
    if (!current) return
    current.stop()
    current.disconnect()
    current = undefined
  }

  function mute() {
    enabled = false
    stop()
  }

  function play(kind) {
    if (!enabled || context.state !== 'running') return
    if (kind !== 'turn' && !Object.hasOwn(notes, kind)) return
    try {
      if (!clips.has(kind)) clips.set(kind, kind === 'turn' ? paper() : chime(notes[kind]))
      stop()
      const source = context.createBufferSource()
      source.buffer = clips.get(kind)
      source.connect(context.destination)
      source.onended = () => {
        source.disconnect()
        if (current === source) current = undefined
      }
      source.start()
      current = source
    } catch {
      mute()
    }
  }

  return { enable, mute, play }
})()
