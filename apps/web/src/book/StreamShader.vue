<script setup lang="ts">
/* global HTMLCanvasElement, WebGLRenderingContext, window */
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Geometry } from '@astral/core'

const props = defineProps<{ geometry: Geometry; color: string }>()
const canvas = ref<HTMLCanvasElement>()
const vertex = `
attribute vec4 samplePoint;
uniform float time;
varying float heat;
void main() {
  float progress = samplePoint.z;
  float age = fract(time + samplePoint.w - progress);
  heat = exp(-age * 21.0) * smoothstep(0.0, 0.04, progress)
      * smoothstep(0.0, 0.04, 1.0 - progress);
  gl_Position = vec4(samplePoint.xy / vec2(320.0,-320.0), 0.0, 1.0);
  gl_PointSize = 12.0 + 40.0 * heat;
}`
const fragment = `
precision mediump float;
uniform vec4 ink;
varying float heat;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p,p);
  float core = exp(-32.0*r2);
  float alpha = ink.a * heat * (core + 0.28 * exp(-4.0*r2));
  gl_FragColor = vec4(mix(ink.rgb,vec3(1.0),core)*alpha,alpha);
}`

function createProgram(gl: WebGLRenderingContext) {
  const program = gl.createProgram()
  if (!program) return
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  gl.deleteProgram(program)
}

let dispose: (() => void) | undefined
onMounted(() => {
  const gl = canvas.value?.getContext('webgl', { alpha: true, depth: false, antialias: false })
  if (!gl) return
  const program = createProgram(gl)
  if (!program) return
  const buffer = gl.createBuffer()
  if (!buffer) {
    gl.deleteProgram(program)
    return
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const attribute = gl.getAttribLocation(program, 'samplePoint')
  gl.enableVertexAttribArray(attribute)
  gl.vertexAttribPointer(attribute, 4, gl.FLOAT, false, 0, 0)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const time = gl.getUniformLocation(program, 'time')
  const ink = gl.getUniformLocation(program, 'ink')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0
  let count = 0
  const paint = (now: number) => {
    if (gl.isContextLost()) return
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (reduced.matches || !count) return
    gl.uniform1f(time, (now % 3600) / 3600)
    gl.drawArrays(gl.POINTS, 0, count)
    frame = window.requestAnimationFrame(paint)
  }
  const refresh = () => {
    window.cancelAnimationFrame(frame)
    paint(window.performance.now())
  }
  watch(
    () => [props.geometry, props.color] as const,
    ([geometry, color]) => {
      // Upload the final rotated and jittered coordinates once per edit.
      const data: number[] = []
      geometry.shapes.forEach((shape, i) => {
        if (shape.kind !== 'polyline') return
        shape.points.forEach(({ x, y }, j) => {
          data.push(x, y, j / (shape.points.length - 1), (i * 0.618034) % 1)
        })
      })
      count = geometry.opacity ? data.length / 4 : 0
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
      const rgb = parseInt(color.slice(1), 16)
      gl.uniform4f(
        ink,
        (rgb >> 16) / 255,
        ((rgb >> 8) & 255) / 255,
        (rgb & 255) / 255,
        geometry.opacity,
      )
      refresh()
    },
    { immediate: true },
  )
  reduced.addEventListener('change', refresh)
  dispose = () => {
    reduced.removeEventListener('change', refresh)
    window.cancelAnimationFrame(frame)
    gl.deleteBuffer(buffer)
    gl.useProgram(null)
    gl.deleteProgram(program)
  }
})
onUnmounted(() => dispose?.())
</script>

<template>
  <canvas ref="canvas" width="1280" height="1280" aria-hidden="true" class="stream-shader" />
</template>

<style scoped>
.stream-shader {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
