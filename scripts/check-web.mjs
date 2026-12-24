/* global URL,document,window,Image */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { log } from 'node:console'
import { atlasSamples } from './graphics-samples.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'msedge' })
const errors = []
async function page(width = 1440, height = 900) {
  const p = await browser.newPage({ viewport: { width, height }, offline: true, hasTouch: true })
  p.setDefaultTimeout(4200)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    window.starts = 0
    const start = window.AudioBufferSourceNode.prototype.start
    window.AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      window.starts++
    }
  })
  await p.goto(new URL('../dist/web-01.html', import.meta.url).href)
  await p.waitForSelector('#start')
  return p
}
const number = (k) => 'input[type=number][data-key=' + k + ']'
try {
  let p = await page()
  const click = (s) => p.click(s)
  const field = (k) => p.inputValue(number(k))
  async function edit(k, n) {
    await p.fill(number(k), String(n))
    await p.keyboard.press('Enter')
    assert.equal(await field(k), String(n))
  }
  async function download(s) {
    const [file] = await Promise.all([p.waitForEvent('download'), click(s)])
    return readFile(await file.path())
  }
  async function output(format) {
    await click('#output')
    await p.selectOption('#format', format)
    return download('#download')
  }
  async function upload(buffer) {
    await p.setInputFiles('#json', { name: 'test.json', mimeType: 'application/json', buffer })
  }
  await click('#prev')
  assert.equal(await p.textContent('#count'), '22 / 22')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.textContent('#count'), '01 / 22')
  assert.equal(await p.evaluate(() => window.starts), 0)
  await click('#atlas .sound-toggle')
  await p.waitForFunction(() => window.starts === 1)
  for (let i = 0; i < atlasSamples.length; i++) await click('#next')
  await p.locator('#art').hover()
  await p.mouse.wheel(0, -100)
  await p.waitForSelector('#art [data-count="49"]')
  await click('#start')
  await p.waitForTimeout(800)
  assert.equal(await field('count'), '49')
  assert.equal(await p.getAttribute('#studio .sound-toggle', 'aria-pressed'), 'true')
  assert.ok(await p.evaluate(() => window.starts >= 7))
  await edit('radius', 520)
  await click('#back')
  await click('#next')
  await click('#start')
  await edit('innerRatio', 32)
  await click('[data-pick=radial-array]')
  await edit('radius', 453)
  await click('#back')
  assert.match(await p.textContent('#name'), /同心圆 · 环形排列/)
  await click('#prev')
  await click('#start')
  assert.equal(await field('radius'), '520')
  await click('#undo')
  assert.equal(await field('radius'), '600')
  assert.equal(await field('count'), '49')
  await click('#redo')
  await click('#back')
  await click('#next')
  await click('#start')
  assert.equal(await field('radius'), '453')
  await click('#undo')
  await click('#undo')
  assert.equal(await field('innerRatio'), '32')
  await click('#reset')
  assert.equal(await field('innerRatio'), '10')
  await click('#preset')
  const savedChoice = p.locator('[data-use="0"]')
  assert.equal(await savedChoice.getAttribute('aria-current'), 'true')
  const savedPreview = await savedChoice.locator('img').getAttribute('src')
  await click('[data-builtin=dense]')
  assert.equal(await field('count'), '48')
  assert.equal(await savedChoice.getAttribute('aria-current'), 'false')
  assert.notEqual(await p.getAttribute('[data-builtin=dense] img', 'src'), savedPreview)
  await click('[data-builtin=dense]')
  await click('#undo')
  assert.equal(await field('count'), '18')
  await click('#redo')
  assert.equal(await field('count'), '48')
  await click('[data-use="0"]')
  assert.equal(await field('count'), '18')
  await click('#focus')
  assert.ok(await p.isHidden('#left'))
  await p.keyboard.press('Escape')
  assert.ok(await p.isVisible('#right'))
  await click('#studio .sound-toggle')
  const starts = await p.evaluate(() => window.starts)
  await p.selectOption('#studio .motion-picker', 'off')
  await click('#back')
  assert.equal(await p.inputValue('#atlas .motion-picker'), 'off')
  await click('#prev')
  await click('#start')
  assert.equal(await p.evaluate(() => window.starts), starts)
  assert.equal(await p.locator('.ghost,.flying,.outgoing').count(), 0)
  log('Atlas, audio, history, presets and focus passed')

  await click('#modes button:nth-child(2)')
  const handle = await p.locator('#board [data-drag=r]').boundingBox()
  await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await p.mouse.down()
  await p.mouse.move(handle.x + handle.width / 2 - 50, handle.y + handle.height / 2, { steps: 6 })
  await p.mouse.up()
  assert.ok(Number(await field('radius')) < 520)
  await click('#undo')
  assert.equal(await field('radius'), '520')
  await click('#plus')
  assert.equal(await p.textContent('#fit'), '120%')
  await click('#fit')
  await click('#hand')
  const before = await p.locator('#board').boundingBox()
  await p.mouse.move(before.x + 100, before.y + 100)
  await p.mouse.down()
  await p.mouse.move(before.x + 170, before.y + 130, { steps: 4 })
  await p.mouse.up()
  const moved = await p.locator('#board').boundingBox()
  assert.equal(moved.x - before.x, 70)
  assert.equal(moved.y - before.y, 30)
  await click('#hand')
  await click('#fit')
  assert.deepEqual(await p.locator('#board').boundingBox(), before)
  await click('#tabs button:nth-child(2)')
  await click('[data-op=new]')
  await click('[data-pick=dot-matrix]')
  await edit('count', 7)
  await click('#tabs button:nth-child(2)')
  await click('[data-lock="1"]')
  assert.equal(await p.isDisabled(number('count')), true)
  await click('#tabs button:nth-child(3)')
  assert.equal(await p.locator('[data-builtin]:disabled').count(), 4)
  assert.equal(await savedChoice.isDisabled(), true)
  await click('#tabs button:nth-child(2)')
  const saved = await output('JSON')
  const scene = JSON.parse(saved)
  assert.equal(scene.layers.length, 2)
  assert.equal(scene.index, 1)
  assert.equal(scene.layers[1].locked, true)
  const svg = await output('SVG')
  assert.equal((svg.toString().match(/<circle /g) || []).length, 49)
  assert.equal((svg.toString().match(/<path /g) || []).length, 49)
  assert.doesNotMatch(svg.toString(), /FIG|guide|paperdots|data-drag|image|<text/)
  await click('#theme')
  await p.selectOption('#bg', '3')
  await click('#modes button:nth-child(3)')
  assert.deepEqual(await output('SVG'), svg)
  await click('[data-eye="1"]')
  assert.doesNotMatch((await output('SVG')).toString(), /<circle /)
  await click('[data-eye="0"]')
  await click('#output')
  assert.equal(await p.isDisabled('#download'), true)
  await click('#closeExport')
  await upload(saved)
  await p.waitForSelector('#board [data-generator=dot-matrix]')
  assert.deepEqual(await output('JSON'), saved)
  await upload(Buffer.from('{}'))
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('字段'))
  assert.deepEqual(await output('JSON'), saved)
  await click('[data-lock="1"]')
  await click('[data-op=down]')
  assert.equal(JSON.parse(await output('JSON')).index, 0)
  await click('[data-op=up]')
  await click('#output')
  await p.selectOption('#format', 'PNG')
  await p.fill('#width', '4097')
  await p.selectOption('#scale', '2')
  assert.equal(await p.isDisabled('#download'), true)
  await p.fill('#width', '512')
  await p.fill('#height', '400')
  const png = await download('#download')
  assert.equal(png.readUInt32BE(16), 1024)
  assert.equal(png.readUInt32BE(20), 800)
  await p.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 800
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, 1024, 800).data
    if (pixels[3] || !pixels.some((v, i) => i % 4 === 3 && v > 0))
      throw new Error('Invalid transparent PNG')
  }, png.toString('base64'))
  const single = await output('PARAMS')
  assert.equal(JSON.parse(single).generatorId, 'dot-matrix')
  await upload(single)
  await p.waitForFunction(() => document.querySelectorAll('#board [data-generator]').length === 1)
  assert.equal(await field('count'), '7')
  await click('#undo')
  assert.equal(await p.locator('#board [data-generator]').count(), 2)
  log('Construction, layer editing, image and JSON round trips passed')

  await p.selectOption('#studio .motion-picker', 'light')
  await click('#back')
  await click('#next')
  await click('#start')
  assert.equal(await p.inputValue('#studio .motion-picker'), 'light')
  await p.selectOption('#studio .motion-picker', 'full')
  await click('#back')
  await click('#plates button:nth-child(5)')
  await click('#start')
  const mid = await output('SVG')
  assert.equal(mid.toString().match(/<polyline /g).length, 24)
  await p.waitForTimeout(800)
  assert.deepEqual(await output('SVG'), mid)
  assert.equal(await p.locator('.ghost,.outgoing,.flying').count(), 0)
  await click('#back')
  const rays = p.locator('#art [data-generator=rays] > line')
  for (const from of ['square-grid', 'star-ring']) {
    await click('[data-plate=' + from + ']')
    await click('[data-plate=rays]')
    assert.equal(await rays.count(), 96)
    assert.ok(
      await rays.evaluateAll((lines) =>
        lines.every((line) => {
          const frames = line.getAnimations()[0]?.effect.getKeyframes()
          return (
            frames &&
            parseFloat(frames[0].strokeDashoffset) > 0 &&
            parseFloat(frames.at(-1).strokeDashoffset) === 0
          )
        }),
      ),
    )
  }
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForFunction(() => document.body.dataset.motion === 'off')
  assert.ok(
    await rays.evaluateAll((lines) =>
      lines.every(
        (line) =>
          !line.getAnimations().length &&
          !line.style.strokeDashoffset &&
          !line.style.strokeDasharray,
      ),
    ),
  )
  await click('#start')
  await p.waitForSelector('#studio select.motion-picker:disabled')
  await click('#back')
  await click('#next')
  assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
  // Reload now restores the project. Default samples need a fresh browser context.
  await p.close()
  p = await page()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForFunction(() => document.body.dataset.motion === 'off')
  await click('#atlas .sound-toggle')
  await p.waitForFunction(() => window.starts === 1)
  for (const [id, tags] of atlasSamples) {
    await click('#start')
    const layer = '#board [data-generator="' + id + '"]'
    assert.equal(
      await p.locator(layer + ' > *').count(),
      Object.values(tags).reduce((sum, n) => sum + n, 0),
      id,
    )
    const sounds = await p.evaluate(() => window.starts)
    const vector = await output('SVG')
    for (const [element, count] of Object.entries(tags)) {
      assert.equal(await p.locator(layer + ' > ' + element).count(), count, id)
      assert.equal(vector.toString().split('<' + element + ' ').length - 1, count, id)
    }
    await p.waitForFunction((n) => window.starts === n + 1, sounds)
    const file = JSON.parse(await output('PARAMS'))
    assert.match(await p.textContent('#params label'), /^\s*图形颜色/)
    for (const key of [
      'amplitude',
      'lineSpan',
      'lineLength',
      'barHeight',
      'extrudeDepth',
      'elevation',
      'spread',
      'bend',
      'jitter',
      'weight',
      'radius',
      'x',
      'y',
    ]) {
      if (!(key in file.parameters)) continue
      const frame = ['radius', 'x', 'y'].includes(key)
      assert.equal(
        await p.textContent(number(key) + ' + small'),
        frame || key === 'weight' ? 'px' : '',
        key,
      )
      assert.equal(Number(await field(key)), file.parameters[key] * (frame ? 2.5 : 1), key)
    }
    assert.equal(file.generatorId, id)
    assert.equal(file.seed, 1024)
    await click('#back')
    await click('#next')
  }
  log('All 22 plates, SVG primitives, parameter files and download sounds passed')
  await click('[data-plate=waves]')
  await click('#start')
  await edit('amplitude', 92)
  await click('[data-pick=basic-shapes]')
  const shapeType = '#params select[data-key=shapeType]'
  await p.selectOption(shapeType, { label: '正方形' })
  assert.equal(await p.locator('#board [data-active=true] > polygon').count(), 6)
  assert.equal(JSON.parse(await output('PARAMS')).parameters.shapeType, 2)
  await click('#undo')
  assert.equal(await p.inputValue(shapeType), '0')
  await click('#back')
  await click('#start')
  await click('#undo')
  assert.equal(await field('amplitude'), '92')
  for (const [id, key, label, value] of [
    ['halftone', 'toneField', '径向渐变', 3],
    ['ascii', 'glyphField', '螺旋', 4],
  ]) {
    await click('[data-pick=' + id + ']')
    const selector = '#params select[data-key=' + key + ']'
    const art = p.locator('#board [data-active=true]')
    const before = await art.innerHTML()
    await p.selectOption(selector, { label })
    assert.notEqual(await art.innerHTML(), before)
    assert.equal(JSON.parse(await output('PARAMS')).parameters[key], value)
    await click('#undo')
    assert.equal(await art.innerHTML(), before)
  }
  log('Frame and local units, color, ray tracing and field choices passed')
  const short = await page(390, 520)
  const touch = await short.context().newCDPSession(short)
  const art = await short.locator('#art').boundingBox()
  for (const [type, dy] of [
    ['touchStart', 120],
    ['touchMove', 80],
    ['touchMove', 10],
    ['touchEnd', 0],
  ])
    await touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: dy ? [{ x: 180, y: art.y + dy }] : [],
    })
  await short.waitForFunction(() => window.scrollY > 0)
  assert.equal(await short.textContent('#count'), '01 / 22')
  await short.close()
  const m = await page(390, 844)
  await m.emulateMedia({ reducedMotion: 'reduce' })
  await m.click('#prev')
  await m.locator('#plates [data-plate=streams][aria-pressed=true]').waitFor()
  assert.ok(
    await m.locator('[data-plate=streams]').evaluate((el) => {
      const item = el.getBoundingClientRect(),
        rail = el.parentElement.getBoundingClientRect()
      return item.left >= rail.left - 1 && item.right <= rail.right + 1
    }),
  )
  await m.click('#next')
  const c = await m.context().newCDPSession(m)
  for (const [type, x] of [
    ['touchStart', 300],
    ['touchMove', 192],
    ['touchMove', 90],
    ['touchEnd', 0],
  ])
    await c.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 420 }] : [] })
  await m.waitForFunction(() => document.querySelector('#count').textContent === '02 / 22')
  await m.click('#start')
  await m.click('#panel')
  await m.fill(number('radius'), '500')
  await m.click('#tree')
  assert.ok(await m.isHidden('#right'))
  assert.ok(await m.isVisible('#left'))
  await m.click('[data-pick=hud-lines]')
  assert.ok(await m.isHidden('#left'))
  await m.click('#panel')
  assert.equal(await m.inputValue(number('bend')), '34')
  assert.equal(await m.evaluate(() => document.body.scrollWidth), 390)
  assert.deepEqual(errors, [])
  log('Motion interruption, reduced motion, touch and mobile panels passed')
} finally {
  await browser.close()
}
