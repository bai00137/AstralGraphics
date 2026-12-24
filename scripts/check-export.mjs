/* global URL,document,Image,DOMParser */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { table } from 'node:console'
import { atlasSamples as samples } from './graphics-samples.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const web = createRequire(new URL('../apps/web/package.json', import.meta.url))
const { createServer } = await import(pathToFileURL(web.resolve('vite')).href)
const server = await createServer({
  root: fileURLToPath(new URL('../apps/web/', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'msedge' })
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?render')
  const plate = (id) => page.locator('nav button[data-generator="' + id + '"]')
  const frame = page.getByLabel('画幅')
  const slider = page.locator('input[type=range]')
  const upload = (buffer) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'parameters.json',
      mimeType: 'application/json',
      buffer,
    })
  async function download(format) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button[data-export=' + format + ']'),
    ])
    assert.ok(file.suggestedFilename().endsWith('.' + format))
    return readFile(await file.path())
  }
  const rows = []
  for (const [i, [id, tags]] of samples.entries()) {
    const count = Object.values(tags).reduce((sum, n) => sum + n, 0)
    await plate(id).click()
    await frame.selectOption({ index: 1 })
    await slider.fill('60')
    await page.getByLabel('PNG倍率').selectOption({ index: 1 })
    const png = await download('png')
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    const svg = (await download('svg')).toString('utf8')
    const peak = await page.evaluate(
      async ({ png, svg, tags, count }) => {
        const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
        if (
          xml.documentElement.localName !== 'svg' ||
          xml.querySelector('image,foreignObject,script,text,filter') ||
          xml.documentElement.firstElementChild?.childElementCount !== count ||
          Object.entries(tags).some(([tag, n]) => xml.querySelectorAll(tag).length !== n)
        )
          throw new Error('Unexpected SVG primitives')
        if (tags.path && !xml.querySelector('path[d]')?.getAttribute('d').match(/C.+Z/))
          throw new Error('Missing editable curves')
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        const peaks = [],
          bounds = []
        for (const [src, w, h] of [
          ['data:image/png;base64,' + png, 1280, 800],
          ['data:image/svg+xml,' + encodeURIComponent(svg), 640, 400],
        ]) {
          const img = new Image()
          img.src = src
          await img.decode()
          if (img.naturalWidth !== w || img.naturalHeight !== h)
            throw new Error('Incorrect dimensions')
          canvas.width = w
          canvas.height = h
          ctx.drawImage(img, 0, 0)
          const pixels = ctx.getImageData(0, 0, w, h).data
          let max = 0,
            left = w,
            top = h,
            right = 0,
            bottom = 0
          for (let j = 3; j < pixels.length; j += 4) {
            if (!pixels[j]) continue
            max = Math.max(max, pixels[j])
            const x = (j >> 2) % w,
              y = Math.floor((j >> 2) / w)
            left = Math.min(left, x)
            top = Math.min(top, y)
            right = Math.max(right, x)
            bottom = Math.max(bottom, y)
          }
          bounds.push([left, top, right, bottom])
          if (pixels[3] || Math.abs(max - 153) > 2) throw new Error('Unexpected alpha ' + max)
          peaks.push(max)
        }
        // The ink must scale with the PNG dimensions, not just its blank canvas.
        if (bounds[0].some((v, i) => Math.abs(v - 2 * bounds[1][i]) > 3))
          throw new Error('PNG and SVG bounds differ')
        return peaks
      },
      { png: png.toString('base64'), svg, tags, count },
    )
    const json = await download('json')
    const data = JSON.parse(json.toString())
    assert.equal(data.format, 'astralgraphics.parameters')
    assert.equal(data.version, 1)
    assert.equal(data.generatorId, id)
    assert.equal(data.parameters.opacity, 60)
    assert.deepEqual([data.frame.width, data.frame.height], [640, 400])
    await plate(samples[(i + 1) % samples.length][0]).click()
    await frame.selectOption({ index: 0 })
    await slider.fill('10')
    await upload(json)
    await page.locator('nav button[aria-pressed=true]').and(plate(id)).waitFor()
    assert.equal(await slider.inputValue(), '60')
    assert.deepEqual(JSON.parse((await download('json')).toString()), data)
    assert.equal((await download('svg')).toString(), svg)
    assert.deepEqual(await download('png'), png)
    rows.push({ id, count, pngAlpha: peak[0], svgAlpha: peak[1] })
  }
  // Use a frame and a seed unavailable from the two preview presets.
  await plate('hud-lines').click()
  const custom = JSON.parse((await download('json')).toString())
  custom.seed = 0xffffffff
  custom.frame = { width: 721, height: 433, color: '#884422', scale: 0.73 }
  Object.assign(custom.parameters, { count: 7, bend: 14, opacity: 37.5, jitter: 8 })
  await upload(Buffer.from(JSON.stringify(custom)))
  await page.locator('canvas[width="721"][height="433"]').waitFor()
  assert.equal(await slider.inputValue(), '37.5')
  assert.deepEqual(JSON.parse((await download('json')).toString()), custom)
  const vector = (await download('svg')).toString()
  assert.match(vector, /stroke="#884422"/)
  assert.equal(vector.match(/<polyline /g)?.length, 14)
  for (const n of [1, 4]) {
    await page.getByLabel('PNG倍率').selectOption(String(n))
    const png = await download('png')
    assert.equal(png.readUInt32BE(16), 721 * n)
    assert.equal(png.readUInt32BE(20), 433 * n)
  }
  const before = await download('json')
  for (const bad of [
    Buffer.from('{'),
    Buffer.from(JSON.stringify({ ...custom, version: 999 })),
    Buffer.alloc(65537),
  ]) {
    await upload(bad)
    await page.getByRole('alert').waitFor()
    assert.deepEqual(await download('json'), before)
  }
  assert.deepEqual(errors, [])
  table(rows)
} finally {
  await Promise.all([browser?.close(), server.close()])
}
