/* global URL, document, Image */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { log } from 'node:console'
const { chromium } = createRequire(import.meta.url)('playwright')

// GPU compositing may round a static edge differently by one RGB level.
async function peakChange(frames) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const images = await Promise.all(
    frames.map(async (bytes) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + bytes
      await image.decode()
      return image
    }),
  )
  canvas.width = images[0].width
  canvas.height = images[0].height
  const [a, b] = images.map((image) => {
    if (image.width !== canvas.width || image.height !== canvas.height) throw Error('Board resized')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data
  })
  let peak = 0
  for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i] - b[i]))
  return peak
}

for (const enabled of [true, false]) {
  const browser = await chromium.launch({
    channel: 'msedge',
    args: enabled ? ['--use-angle=swiftshader'] : ['--disable-webgl'],
  })
  try {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'no-preference',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(6000)
    await page.goto(new URL('../dist/web-01.html', import.meta.url).href)
    await page.click('#prev')
    await page.click('#start')
    const shader = page.locator('#board canvas.stream-shader')
    await shader.waitFor()
    const paths = page.locator('#board [data-generator=streams] polyline')
    assert.equal(await paths.count(), 24)
    assert.equal(await shader.evaluate((c) => !!c.getContext('webgl')), enabled)
    await page.waitForTimeout(1400)
    const shot = () => page.locator('#board').screenshot()
    const geometry = () => paths.evaluateAll((lines) => lines.map((line) => line.outerHTML))
    const before = await geometry()
    const first = await shot()
    await page.waitForTimeout(350)
    const peak = await page.evaluate(
      peakChange,
      [first, await shot()].map((frame) => frame.toString('base64')),
    )
    assert.deepEqual(await geometry(), before)
    assert.equal(peak > 1, enabled, 'Peak channel change: ' + peak)
    log('Peak channel change', peak)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await shader.waitFor({ state: 'detached' })
    assert.equal(await paths.count(), 24)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await shader.waitFor()
    await page.click('#modes button:last-child')
    await shader.waitFor({ state: 'detached' })
    assert.equal(await paths.count(), 24)
    assert.deepEqual(errors, [])
    log('Stream preview passed, WebGL enabled:', enabled)
  } finally {
    await browser.close()
  }
}
