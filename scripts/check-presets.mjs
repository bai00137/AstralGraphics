/* global URL, DOMParser, Image, document */
import assert from 'node:assert/strict'
import { log, table } from 'node:console'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const generators = [
  ['radial-array', 'path'],
  ['concentric-circles', 'circle'],
  ['circular-scale', 'line'],
  ['dot-matrix', 'circle'],
  ['hud-lines', 'polyline'],
  ['halftone', 'circle'],
  ['barcode', 'line'],
  ['waves', 'polyline'],
  ['repeat-lines', 'line'],
  ['polygon-grid', 'polygon'],
  ['basic-shapes', 'circle,polygon'],
  ['nested-shapes', 'polygon'],
  ['square-grid', 'polygon'],
  ['rays', 'line'],
  ['star-ring', 'path'],
  ['mock-code', 'line'],
  ['ascii', 'line,circle'],
  ['extrusion', 'line,polygon'],
  ['contours', 'polygon'],
  ['globe', 'circle,polyline,polygon'],
  ['terrain', 'polygon,polyline,line'],
  ['streams', 'polyline'],
]
const width = 400
const height = 320

// Run in the browser. Compare actual downloaded files to the selected workbench layer.
async function inspect({ svg, png, width, height, factor, file, tag }) {
  const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = xml.documentElement
  const group = root.firstElementChild
  const layer = document.querySelector('#board [data-active="true"]')
  const { count, gradient, opacity } = file.parameters
  let expected = count
  if (file.generatorId === 'dot-matrix') expected *= gradient === 100 ? count - 1 : count
  if (file.generatorId === 'hud-lines') expected *= 2
  if (['halftone', 'polygon-grid', 'square-grid'].includes(file.generatorId)) expected *= count
  if (file.generatorId === 'extrusion') expected += (count - 1) * file.parameters.facetCount
  if (file.generatorId === 'terrain') expected = 3 * count * count
  if (file.generatorId === 'globe') {
    // Projection clips the rear hemisphere, which can hide entire grid lines.
    expected = layer.childElementCount
    if (
      layer.querySelectorAll('circle').length !== 1 ||
      expected < 2 ||
      expected > 1 + count + file.parameters.latitudes
    )
      throw new Error('Unexpected visible globe grid')
  }
  if (['mock-code', 'ascii'].includes(file.generatorId)) {
    expected = layer.childElementCount
    if (!expected || expected > count * count * 2) throw new Error('Unexpected cell count')
  }
  if (
    root.localName !== 'svg' ||
    root.childElementCount !== 1 ||
    group.localName !== 'g' ||
    group.childElementCount !== expected ||
    layer.childElementCount !== expected ||
    group.getAttribute('opacity') !== String(opacity / 100)
  )
    throw new Error('Incorrect SVG layer, primitive count or opacity')
  for (const [i, shape] of Array.from(group.children).entries()) {
    if (!tag.split(',').includes(shape.localName) || !shape.isEqualNode(layer.children[i]))
      throw new Error('Unexpected or non-editable SVG primitive ' + i)
    if (tag === 'path' && !/^M.+C.+Z$/.test(shape.getAttribute('d')))
      throw new Error('Missing closed Bézier path')
    if (![shape.getAttribute('stroke'), shape.getAttribute('fill')].includes(file.frame.color))
      throw new Error('Incorrect SVG color')
  }
  // Rasterize SVG at the PNG's output size. Normalize by ink, excluding transparent margins.
  const canvas = document.createElement('canvas')
  canvas.width = width * factor
  canvas.height = height * factor
  // Rasterize the SVG reference on the same readback backend as the PNG.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  async function pixels(src, scale) {
    const image = new Image()
    image.src = src
    await image.decode()
    if (image.naturalWidth !== width * scale || image.naturalHeight !== height * scale)
      throw new Error('Unexpected dimensions')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    if (data[3] || data[data.length - 1]) throw new Error('Opaque background')
    return data
  }
  const a = await pixels('data:image/svg+xml,' + encodeURIComponent(svg), 1)
  const b = await pixels('data:image/png;base64,' + png, factor)
  let ink = 0,
    error = 0,
    peak = 0,
    darkest = 3
  for (let i = 3; i < a.length; i += 4) {
    ink += Math.max(a[i], b[i])
    error += Math.abs(a[i] - b[i])
    peak = Math.max(peak, a[i], b[i])
    if (b[i] > b[darkest]) darkest = i
  }
  if (!ink || peak > Math.ceil(opacity * 2.55) + 1) throw new Error('Empty or over-opaque image')
  const rgb = file.frame.color.slice(1).match(/../g)
  if (rgb.some((hex, c) => Math.abs(parseInt(hex, 16) - b[darkest - 3 + c]) > 2))
    throw new Error(
      'Incorrect PNG color ' + [file.generatorId, factor, ...b.slice(darkest - 3, darkest + 1)],
    )
  return { shapes: expected, alphaError: error / ink }
}

async function download(page, format, factor) {
  await page.click('#output')
  await page.selectOption('#format', format)
  if (format !== 'PARAMS') {
    await page.fill('#width', String(width))
    await page.fill('#height', String(height))
    if (format === 'PNG') await page.selectOption('#scale', String(factor))
  }
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  const extension = format === 'PARAMS' ? 'json' : format.toLowerCase()
  assert.ok(file.suggestedFilename().endsWith('.' + extension))
  return readFile(await file.path())
}

async function run(browser, samples) {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(new URL('../dist/web-01.html', import.meta.url).href)
  await page.click('#start')
  const color = '#a44523'
  const rows = []
  for (const [id, tag] of samples) {
    await page.click('#tabs button:first-child')
    await page.click('[data-pick="' + id + '"]')
    await page.locator('#params input[type=color]').fill(color)
    await page.click('#tabs button:last-child')
    const buttons = page.locator('[data-builtin]')
    const ids = await buttons.evaluateAll((nodes) => nodes.map((n) => n.dataset.builtin))
    assert.equal(new Set(ids).size, 4, id)
    assert.equal(ids.length, 4, id)
    const previews = await buttons.locator('img').evaluateAll(async (images) => {
      await Promise.all(images.map((image) => image.decode()))
      return images.map((image) => image.src)
    })
    assert.equal(new Set(previews).size, 4, id + ' thumbnails')
    const vectors = new Set()
    for (const [i, preset] of ids.entries()) {
      const label = id + '/' + preset
      await buttons.nth(i).click()
      assert.equal(await buttons.nth(i).getAttribute('aria-current'), 'true', label)
      assert.equal(await page.locator('#params input:invalid').count(), 0, label)
      const json = await download(page, 'PARAMS')
      const file = JSON.parse(json)
      assert.equal(file.format, 'astralgraphics.parameters')
      assert.equal(file.version, 1)
      assert.equal(file.generatorId, id)
      assert.equal(file.seed, 1024)
      assert.equal(file.frame.color, color)
      const controls = await page
        .locator('#params [data-default]')
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.default))
      assert.deepEqual(controls.sort(), [...Object.keys(file.parameters), 'seed'].sort(), label)
      const svg = (await download(page, 'SVG')).toString()
      assert.doesNotMatch(svg, /FIG|paperdots|data-drag|<image|<text|<filter|NaN|Infinity/)
      assert.ok(!vectors.has(svg), 'Duplicate geometry ' + label)
      vectors.add(svg)
      const images = new Map()
      const row = { id, preset }
      for (const factor of [1, 2, 4]) {
        const png = await download(page, 'PNG', factor)
        assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
        const stats = await page.evaluate(inspect, {
          svg,
          png: png.toString('base64'),
          width,
          height,
          factor,
          file,
          tag,
        })
        assert.ok(stats.alphaError < 0.05, label + ' alpha error ' + stats.alphaError)
        row.shapes = stats.shapes
        row['error' + factor + 'x'] = stats.alphaError
        images.set(factor, png)
      }

      // Force an observable change so a silently ignored import cannot pass.
      const opacity = page.locator('#params input[type=number][data-key=opacity]')
      await opacity.fill('0')
      await opacity.press('Enter')
      await page.waitForSelector('#board [data-active=true][opacity="0"]', { state: 'attached' })
      assert.equal(await buttons.nth(i).getAttribute('aria-current'), 'false', label)
      await page.setInputFiles('#json', {
        name: preset + '.json',
        mimeType: 'application/json',
        buffer: json,
      })
      await page.waitForFunction(
        () =>
          Number(document.querySelector('#board [data-active=true]').getAttribute('opacity')) > 0,
      )
      assert.equal(await buttons.nth(i).getAttribute('aria-current'), 'true', label)
      assert.ok(json.equals(await download(page, 'PARAMS')), label + ' JSON changed')
      assert.equal((await download(page, 'SVG')).toString(), svg, label + ' SVG changed')
      for (const [factor, png] of images)
        assert.ok(
          png.equals(await download(page, 'PNG', factor)),
          label + ' PNG changed at ' + factor,
        )
      rows.push(row)
    }
  }
  assert.deepEqual(errors, [])
  await page.close()
  return rows
}

const browser = await chromium.launch({ channel: 'msedge' })
try {
  const results = await Promise.all([0, 8, 16].map((i) => run(browser, generators.slice(i, i + 8))))
  const rows = results.flat()
  table(rows)
  assert.equal(rows.length, 88)
  log(
    'Peak relative alpha error',
    Math.max(...rows.flatMap((row) => [row.error1x, row.error2x, row.error4x])),
  )
} finally {
  await browser.close()
}
