/* global  document, performance, requestAnimationFrame, Event, ImageDecoder, atob */
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { html as currentHtml, runQa, sha256 } from './qa-report.mjs'
import { URL } from 'node:url'
import { argv } from 'node:process'
import { cpus, release, platform, arch } from 'node:os'
import { table } from 'node:console'
import { version } from 'node:process'
import assert from 'node:assert/strict'
const baseline = argv.includes('--baseline-1.0')
  ? '1.0'
  : argv.includes('--baseline-1.1')
    ? '1.1'
    : null
const html = baseline ? new URL('AstralGraphics-' + baseline + '.0.html', currentHtml) : currentHtml
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const options = {
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
  offline: true,
}
let browser
const errors = []
async function newPage() {
  const page = await browser.newPage(options)
  page.on('pageerror', (error) => errors.push(error.message))
  return page
}

const metrics = []
const pngDialogMs = []
async function measure(id, description, count, run) {
  await run(0)
  const samplesMs = []
  for (let i = 1; i <= count; i++) {
    const ms = await run(i)
    assert.ok(Number.isFinite(ms) && ms > 0, id + ' invalid sample ' + i)
    samplesMs.push(Number(ms.toFixed(2)))
  }
  const sorted = samplesMs.toSorted((a, b) => a - b)
  const middle = Math.floor(count / 2)
  metrics.push({
    id,
    description,
    samplesMs,
    medianMs: count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95Ms: sorted[Math.ceil(count * 0.95) - 1],
  })
}

async function startup() {
  const page = await newPage()
  try {
    const start = performance.now()
    await page.goto(html.href)
    await page.waitForSelector('#recovery[data-state=ready]')
    await page.evaluate(() => document.querySelector('#start').click())
    await page.waitForSelector('#board [data-generator=radial-array] > path:nth-child(48)')
    await page.waitForSelector('#save:enabled')
    const elapsed = performance.now() - start
    assert.equal(await page.getAttribute('body', 'data-motion'), 'off')
    return elapsed
  } finally {
    await page.close()
  }
}

async function workbench(id) {
  const page = await newPage()
  await page.goto(html.href)
  await page.waitForSelector('#recovery[data-state=ready]')
  await page.click('[data-plate="' + id + '"]')
  await page.click('#start')
  await page.waitForSelector('#board [data-generator="' + id + '"]')
  assert.equal(await page.inputValue('input[type=number][data-key=seed]'), '1024')
  assert.equal(await page.getAttribute('body', 'data-motion'), 'off')
  return page
}

async function edit(id, low, high) {
  const page = await workbench(id)
  await measure(
    id,
    '数量交替 ' + low + ' / ' + high + '，从派发 input 到 SVG 布局完成，不含屏幕绘制。',
    21,
    async (i) => {
      const count = i % 2 ? low : high
      const { elapsed, circles, width } = await page.evaluate(
        async ({ id, count }) => {
          const field = document.querySelector('#params input[type=range][data-key=count]')
          const layer = document.querySelector('#board [data-generator="' + id + '"]')
          if (Number(layer.dataset.count) === count || field.disabled)
            throw Error('No parameter change')
          await new Promise(requestAnimationFrame)
          field.value = String(count)
          const start = performance.now()
          field.dispatchEvent(new Event('input', { bubbles: true }))
          await Promise.resolve()
          const width = layer.getBBox().width
          const elapsed = performance.now() - start
          field.dispatchEvent(new Event('change', { bubbles: true }))
          return { elapsed, width, circles: layer.querySelectorAll('circle').length }
        },
        { id, count },
      )
      assert.equal(circles, id === 'halftone' ? count * count : count)
      assert.ok(width > 0)
      return elapsed
    },
  )
  await page.close()
}

// Decode outside the timed region. The outermost circle crosses the right-hand ray
// at radius 600 px (3/8 of the output size), shrinking to 300 px on frame 11.
async function checkImage({ data, side, frames }) {
  const decoder = new ImageDecoder({
    data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
    type: 'image/png',
  })
  await decoder.tracks.ready
  if (decoder.tracks.selectedTrack.frameCount !== frames) throw Error('Unexpected frame count')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')
  for (const frameIndex of frames === 1 ? [0] : [0, frames - 1]) {
    const { image } = await decoder.decode({ frameIndex })
    if (image.displayWidth !== side || image.displayHeight !== side)
      throw Error('Unexpected image size')
    ctx.clearRect(0, 0, side, side)
    ctx.drawImage(image, 0, 0)
    image.close()
    const ray = ctx.getImageData(side / 2, side / 2, side / 2, 1).data
    let radius = -1
    for (let x = 0; x < side / 2; x++) if (ray[4 * x + 3]) radius = x
    if (Math.abs(radius - side * (frameIndex === 0 ? 3 / 8 : 3 / 16)) > 3)
      throw Error('Missing or incorrect outer ring')
  }
  decoder.close()
}

async function imageExports() {
  const page = await workbench('concentric-circles')
  async function set(field, n) {
    await page.fill(field, String(n))
    await page.locator(field).blur()
    assert.equal(await page.inputValue(field), String(n))
  }
  async function download(format, side, frames) {
    const timing = frames > 1 ? '，12 帧，24 fps，半径 600 → 300 px' : '，半径 600 px'
    await measure(
      format,
      '同心圆 ' + side + ' × ' + side + timing + '，从触发下载到浏览器临时文件可读，含自动化通信。',
      7,
      async (i) => {
        const opened = performance.now()
        await page.click('#output')
        await page.selectOption('#format', format)
        await set('#width', side)
        await set('#height', side)
        await page.locator('#preview').evaluate((image) => image.decode())
        const download = page.waitForEvent('download')
        const start = performance.now()
        await page.evaluate(() => document.querySelector('#download').click())
        const file = await download
        const path = await file.path()
        const elapsed = performance.now() - start
        if (i && format === 'PNG') pngDialogMs.push(Number((performance.now() - opened).toFixed(2)))
        assert.ok(file.suggestedFilename().endsWith('.' + format.toLowerCase()))
        const data = await readFile(path, 'base64')
        await page.evaluate(checkImage, { data, side, frames })
        return elapsed
      },
    )
  }
  await download('PNG', 1600, 1)
  await page.click('[data-keyframe=radius]')
  await set('#frames', 12)
  assert.equal(await page.inputValue('#fps'), '24')
  await set('#frame', 11)
  await set('input[type=number][data-key=radius]', 300)
  await download('APNG', 480, 12)
  await page.close()
}

await runQa(baseline ? 'benchmark-' + baseline : 'benchmark', { metrics }, async (report) => {
  if (baseline) {
    report.sha256 = sha256(await readFile(html))
    assert.equal(
      report.sha256,
      baseline === '1.1'
        ? 'edeed9a2e7cf7d2dcb9c8ad8aeb4eace977964303c27978c2f0a0062983c9b01'
        : 'fbd95190fb7c08bd3292ee353069cfdaa82d00cf9a789d6d4e96bbb0a5ee2828',
    )
  }
  browser = await chromium.launch({ channel: 'msedge' })
  try {
    await measure(
      'startup',
      '独立上下文，离线页导航到本机恢复就绪、点击开始、首幅 48 条路径可见且可保存。不含浏览器和页面创建。',
      7,
      startup,
    )
    await edit('concentric-circles', 18, 24)
    await edit('halftone', 33, 45)
    await imageExports()
    assert.deepEqual(errors, [])
    Object.assign(report, {
      pngDialogMs,
      environment: {
        os: [platform(), release(), arch()].join(' '),
        cpu: cpus()[0]?.model,
        node: version,
        playwright: require('playwright/package.json').version,
        edge: browser.version(),
        ...options,
        seed: 1024,
      },
      warmupsPerMetric: 1,
      percentile: 'nearest rank',
    })
    table(
      metrics.map(({ id, samplesMs, medianMs, p95Ms }) => ({
        id,
        n: samplesMs.length,
        medianMs,
        p95Ms,
      })),
    )
  } finally {
    await browser.close()
  }
})
