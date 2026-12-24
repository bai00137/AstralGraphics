/* global URL,document,Image,Blob */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { table } from 'node:console'

const { chromium } = createRequire(import.meta.url)('playwright')
const web = createRequire(new URL('../apps/web/package.json', import.meta.url))
const { createServer } = await import(pathToFileURL(web.resolve('vite')).href)
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'msedge' })
  const page = await browser.newPage()
  await page.route('**/render-test.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'render-test.html')
  const results = await page.evaluate(async () => {
    const { catalog } = await import('/packages/generators/src/index.ts')
    const { renderSvg, renderCanvas } = await import('/packages/renderer/src/index.ts')
    const canvas = document.createElement('canvas')
    const raster = document.createElement('canvas')
    const rows = []
    async function compare(id, geometry, options, blank = false) {
      const { width = 640, height = 640 } = options
      renderCanvas(canvas, geometry, options)
      const image = new Image()
      image.src = URL.createObjectURL(
        new Blob([renderSvg(geometry, options)], { type: 'image/svg+xml' }),
      )
      try {
        await image.decode()
        if (
          image.naturalWidth !== width ||
          image.naturalHeight !== height ||
          canvas.width !== width ||
          canvas.height !== height
        )
          throw new Error(id + ' dimensions')
        raster.width = width
        raster.height = height
        raster.getContext('2d').drawImage(image, 0, 0)
      } finally {
        URL.revokeObjectURL(image.src)
      }
      const pixels = (c) => c.getContext('2d').getImageData(0, 0, width, height).data
      const a = pixels(canvas),
        b = pixels(raster)
      let ink = 0,
        error = 0,
        peak = 0
      for (let i = 3; i < a.length; i += 4) {
        ink += Math.max(a[i], b[i])
        error += Math.abs(a[i] - b[i])
        peak = Math.max(peak, a[i], b[i])
      }
      if (blank ? ink !== 0 : !ink || peak > Math.ceil(geometry.opacity * 255) + 1)
        throw new Error(id + ' coverage or opacity')
      rows.push({ id, width, height, peak, alphaError: ink ? error / ink : 0 })
      return [a, b]
    }
    for (const [id, p] of catalog) {
      await compare(id, p.run(), {})
      await compare(id, p.run({ opacity: 48, x: 15, y: -18, angle: 27, jitter: 5 }, 1024), {
        width: 512,
        height: 384,
        scale: 0.65,
      })
    }
    // Two identical dots must not compound group opacity. Expected center = (80,24).
    const options = { width: 128, height: 96, scale: 2, color: '#ff0000' }
    const dot = { kind: 'dot', cx: 8, cy: -12, r: 6 }
    const pair = { shapes: [dot, dot], opacity: 0.5 }
    for (const pixels of await compare('overlap', pair, options)) {
      for (const x of [68, 80, 91]) {
        const i = (24 * 128 + x) * 4
        if (
          pixels[i] !== 255 ||
          pixels[i + 1] ||
          pixels[i + 2] ||
          Math.abs(pixels[i + 3] - 128) > 8
        )
          throw new Error('Incorrect dot transform, color or group opacity')
      }
      if (pixels[(24 * 128 + 92) * 4 + 3] || pixels[3])
        throw new Error('Expected transparent background')
    }
    await compare('clear', { shapes: [], opacity: 1 }, options, true)
    await compare('hidden', { ...pair, opacity: 0 }, options, true)
    return rows
  })
  table(results)
  assert.equal(results.length, 22 * 2 + 3)
  // Normalize by the combined ink footprint so transparent padding cannot hide differences.
  for (const row of results)
    assert.ok(row.alphaError < 0.05, row.id + ' alpha error ' + row.alphaError)
} finally {
  await Promise.all([browser?.close(), server.close()])
}
