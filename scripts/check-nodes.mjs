/* global document */
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openWorkbench } from './qa-workbench.mjs'
import { log } from 'node:console'
const { chromium } = createRequire(import.meta.url)('playwright')

import { unzip, compareAnimation } from './animation-assertions.mjs'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const { page, errors, click, set, seek, download, output } = await openWorkbench(browser)
  const radius = 'input[type=number][data-key=radius]'
  const pick = (side, key) => click('[data-port=' + side + '-' + key + ']')
  const connect = async (from, to, scale = 1, offset = 0) => {
    await click('#new-link')
    await pick('from', from)
    await pick('to', to)
    if (scale !== 1) await set('#node-scale', scale)
    if (offset) await set('#node-offset', offset)
    await click('#connect')
  }
  const close = () => click('#close-nodes')
  const refused = async (pattern) => {
    assert.match(await page.textContent('#node-status'), pattern)
    assert.ok(await page.isDisabled('#connect'))
  }
  await click('[data-plate=concentric-circles]')
  await click('#start')
  await click('[data-keyframe=radius]')
  await set('#frames', 7)
  await set('#fps', 10)
  await seek(6)
  await set(radius, 300)
  await click('#tabs button:nth-child(2)')
  await click('[data-eye="0"]')
  await click('[data-op=new]')
  await click('#nodes')
  await pick('from', 'color')
  await pick('to', 'radius')
  await refused(/类型/)
  await pick('from', 'radius')
  await set('#node-scale', 101)
  await refused(/倍率/)
  await set('#node-scale', 0.5)
  await set('#node-offset', 20)
  await click('#connect')
  await connect('radius', 'count', 0.1)
  await connect('color', 'color')
  await click('[data-link="1"]')
  assert.ok(await page.isDisabled('#connect'))
  await set('#node-offset', 2)
  await click('#connect')
  await close()
  assert.equal(await page.inputValue(radius), '200')
  for (const selector of [radius, '[data-key=color]', '#toggle-key', '#ease'])
    assert.ok(await page.isDisabled(selector), selector)
  assert.equal(await page.locator('[data-keyframe=radius]').count(), 0)
  await click('[data-driven=radius]')
  await click('#disconnect')
  await close()
  assert.equal(await page.inputValue(radius), '600')
  await click('#undo')
  assert.equal(await page.inputValue(radius), '200')
  await click('#redo')
  assert.ok(await page.isEnabled(radius))
  await click('#undo')
  await click('#nodes')
  await click('#new-link')
  await pick('from', 'x')
  await pick('to', 'radius')
  await refused(/一个输入/)
  await page.selectOption('#from-layer', '1')
  await page.selectOption('#to-layer', '0')
  await pick('from', 'radius')
  await pick('to', 'radius')
  await refused(/循环/)
  await close()
  await click('#play')
  await page.waitForFunction(() => document.querySelector('#frame').value !== '6')
  await click('#play')
  await seek(3)
  await page.waitForSelector('#recovery[data-state=saved]')
  const project = await download('#save')
  const plate = await output('JSON')
  assert.equal(JSON.parse(project).version, 3)
  assert.equal(JSON.parse(plate).links.length, 3)
  await page.reload()
  await page.waitForSelector('#recovery[data-state=restored]')
  await click('#start')
  assert.deepEqual(await download('#save'), project)
  assert.deepEqual(await output('JSON'), plate)
  const invalid = JSON.parse(plate)
  invalid.links.push({
    from: { layer: 1, key: 'radius' },
    to: { layer: 0, key: 'radius' },
    scale: 1,
    offset: 0,
  })
  await page.setInputFiles('#json', {
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalid)),
  })
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('循环'))
  assert.deepEqual(await download('#save'), project)
  await click('#reset')
  await page.setInputFiles('#json', {
    name: 'plate.json',
    mimeType: 'application/json',
    buffer: plate,
  })
  await page.waitForFunction(() =>
    document.querySelector('#status').textContent.includes('plate.json'),
  )
  assert.deepEqual(await output('JSON'), plate)
  await click('#modes button:last-child')
  const zip = unzip(await output('ZIP'))
  assert.equal(zip.length, 7)
  const apng = await output('APNG')
  await compareAnimation(page, zip, apng, 10)
  for (let i = 0; i < 7; i++) {
    await seek(i)
    const circles = page.locator('#board [data-generator=concentric-circles] circle')
    const r = 140 - 10 * i
    assert.equal(Number(await circles.last().getAttribute('r')), r)
    assert.equal(await circles.count(), 26 - 2 * i)
    const params = JSON.parse(await output('PARAMS'))
    assert.equal(params.parameters.radius, r)
    assert.equal(params.parameters.count, 26 - 2 * i)
    assert.deepEqual(await output('PNG'), zip[i])
  }
  await click('#nodes')
  await click('[data-link="1"]')
  for (const width of [1440, 1080, 961, 760, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    const clipped = await page.evaluate(() =>
      ['#node-editor', '.ports', '.heads', '.tools', '.actions', '.formula', '.links'].filter(
        (s) => {
          const el = document.querySelector(s)
          return el.scrollWidth > el.clientWidth + 1
        },
      ),
    )
    assert.deepEqual(clipped, [], String(width) + ': ' + clipped)
    const error = await page.evaluate(() => {
      const path = document.querySelector('.ports path.active')
      const wire = path.getScreenCTM()
      return Math.max(
        ...['from', 'to'].map((side, i) => {
          const pt = path.getPointAtLength(i * path.getTotalLength()).matrixTransform(wire)
          const r = document
            .querySelector('.' + side + ' [aria-pressed=true] i')
            .getBoundingClientRect()
          return Math.hypot(pt.x - r.x - r.width / 2, pt.y - r.y - r.height / 2)
        }),
      )
    })
    assert.ok(error < 2, 'Wire at ' + width + ' missed socket by ' + error + 'px')
  }
  await close()
  // Delay a single-layer import until the two-layer node draft is on screen.
  const single = await output('PARAMS')
  await page.evaluate(() => {
    const read = globalThis.File.prototype.arrayBuffer
    globalThis.File.prototype.arrayBuffer = async function () {
      await new Promise((resolve) => {
        globalThis.finishImport = resolve
      })
      return read.call(this)
    }
  })
  await page.setInputFiles('#json', {
    name: 'single.json',
    mimeType: 'application/json',
    buffer: single,
  })
  await click('#nodes')
  await page.waitForSelector('#node-editor[open] [data-link]')
  await page.evaluate(() => globalThis.finishImport())
  await page.waitForSelector('#node-editor', { state: 'detached', timeout: 2000 })
  assert.equal(await page.locator('[data-driven]').count(), 0)
  assert.deepEqual(errors, [])
  await click('#nodes')
  await page.waitForSelector('#node-editor[open]')
  await close()
  log(
    'Nodes: types, cycles, editing, recovery, v3, hidden source, 7 decoded frames and widths 320–1440 passed',
  )
} finally {
  await browser.close()
}
