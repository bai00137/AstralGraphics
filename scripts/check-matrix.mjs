/* global  DOMParser, document, Image */
import { setNumber as set } from './qa-workbench.mjs'
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { compareAnimation, unzip } from './animation-assertions.mjs'
import { html, runQa } from './qa-report.mjs'
import { atlasSamples } from './graphics-samples.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const timeline = { frames: 3, fps: 12 }
const size = { width: 384, height: 256 }
const opacity = 'input[type=number][data-key=opacity]'

async function download(page, format) {
  await page.click('#output')
  await page.selectOption('#format', format)
  if (format !== 'PARAMS' && format !== 'JSON') {
    await set(page, '#width', size.width)
    await set(page, '#height', size.height)
  }
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  const ext = format === 'PARAMS' ? 'json' : format.toLowerCase()
  assert.ok(file.suggestedFilename().endsWith('.' + ext))
  return readFile(await file.path())
}

function inspectSvg({ svg, width, height }) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  if (
    root.localName !== 'svg' ||
    root.namespaceURI !== 'http://www.w3.org/2000/svg' ||
    root.getAttribute('viewBox') !== `0 0 ${width} ${height}` ||
    root.getAttribute('width') !== String(width) ||
    root.getAttribute('height') !== String(height)
  )
    throw Error('Wrong SVG canvas')
  const group = root.firstElementChild
  const layer = document.querySelector('#board [data-active=true]')
  if (
    root.childElementCount !== 1 ||
    group.localName !== 'g' ||
    group.getAttribute('opacity') !== '0.6' ||
    group.childElementCount !== layer.childElementCount
  )
    throw Error('Wrong SVG layer')
  const shapes = {}
  for (const [i, shape] of Array.from(group.children).entries()) {
    if (shape.childElementCount || !shape.isEqualNode(layer.children[i]))
      throw Error('Unexpected SVG primitive ' + i)
    shapes[shape.localName] = (shapes[shape.localName] ?? 0) + 1
  }
  return shapes
}

async function alpha({ png, width, height }) {
  const image = new Image()
  image.src = 'data:image/png;base64,' + png
  await image.decode()
  if (image.naturalWidth !== width || image.naturalHeight !== height)
    throw Error('Wrong PNG dimensions')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, width, height).data
  let total = 0
  for (let i = 3; i < data.length; i += 4) total += data[i]
  if (!total || data[3] || data.at(-1)) throw Error('Empty or opaque PNG')
  return total
}

async function checkPlate(page, [id, tags]) {
  await page.click('[data-plate="' + id + '"]')
  await page.click('#start')
  await page.click('[data-keyframe=opacity]')
  await set(page, '#frames', timeline.frames)
  await set(page, '#fps', timeline.fps)
  await set(page, '#frame', 2)
  await set(page, opacity, 20)
  const json = await download(page, 'JSON')
  const plate = JSON.parse(json)
  assert.equal(plate.format, 'astralgraphics.plate')
  assert.equal(plate.version, 2)
  assert.deepEqual(plate.timeline, timeline)
  assert.equal(plate.layers.length, 1)
  const { file, keys } = plate.layers[0]
  assert.equal(file.format, 'astralgraphics.parameters')
  assert.equal(file.version, 1)
  assert.equal(file.generatorId, id)
  assert.equal(file.seed, 1024)
  assert.deepEqual(keys, [
    { frame: 0, key: 'opacity', value: 100, easing: 'linear' },
    { frame: 2, key: 'opacity', value: 20, easing: 'linear' },
  ])
  // Disturb the last key before restoring to catch ignored or partial imports.
  await set(page, opacity, 0)
  await page.setInputFiles('#json', {
    name: id + '.json',
    mimeType: 'application/json',
    buffer: json,
  })
  await page.waitForFunction(() => document.querySelector('#frame').value === '0')
  assert.ok(json.equals(await download(page, 'JSON')), id + ' plate round trip')
  await set(page, '#frame', 1)
  const params = await download(page, 'PARAMS')
  assert.deepEqual(JSON.parse(params), { ...file, parameters: { ...file.parameters, opacity: 60 } })
  const svg = await download(page, 'SVG')
  assert.doesNotMatch(svg.toString(), /<image|<filter|NaN|Infinity/)
  const shapes = await page.evaluate(inspectSvg, { svg: svg.toString(), ...size })
  assert.deepEqual(shapes, tags)
  const zip = await download(page, 'ZIP')
  const sequence = unzip(zip)
  assert.equal(sequence.length, timeline.frames)
  const apng = await download(page, 'APNG')
  await compareAnimation(page, sequence, apng, timeline.fps)
  const ink = []
  for (const [frame, bytes] of sequence.entries()) {
    await set(page, '#frame', frame)
    const png = await download(page, 'PNG')
    assert.ok(bytes.equals(png), id + ' PNG/ZIP frame ' + frame)
    ink.push(await page.evaluate(alpha, { png: png.toString('base64'), ...size }))
    assert.ok(
      Math.abs(ink[frame] / ink[0] - [1, 0.6, 0.2][frame]) < 0.01,
      id + ' opacity at frame ' + frame,
    )
  }
  await page.click('#back')
  return {
    id,
    shapes,
    alphaSums: ink,
    bytes: {
      JSON: json.length,
      PARAMS: params.length,
      SVG: svg.length,
      PNG: sequence.map((f) => f.length),
      ZIP: zip.length,
      APNG: apng.length,
    },
  }
}

await runQa('export-matrix', { seed: 1024, size, timeline, rows: [] }, async (report, save) => {
  const { rows } = report
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const page = await browser.newPage({
      offline: true,
      reducedMotion: 'reduce',
      viewport: { width: 1440, height: 900 },
    })
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(html.href)
    await page.waitForSelector('#recovery[data-state=ready]')
    report.browser = 'Edge ' + browser.version()
    assert.equal(atlasSamples.length, 22)
    assert.deepEqual(
      await page
        .locator('[data-plate]')
        .evaluateAll((buttons) => buttons.map((b) => b.dataset.plate)),
      atlasSamples.map(([id]) => id),
    )
    for (const sample of atlasSamples) {
      log('Checking', sample[0])
      report.checking = sample[0]
      await save()
      rows.push(await checkPlate(page, sample))
      delete report.checking
    }
    assert.deepEqual(errors, [])
    log('Export matrix passed', rows.length)
  } finally {
    await browser.close()
  }
})
