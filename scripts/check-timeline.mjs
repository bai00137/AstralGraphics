/* global document */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openWorkbench } from './qa-workbench.mjs'
import { log } from 'node:console'
const { chromium } = createRequire(import.meta.url)('playwright')

import { unzip, compareAnimation } from './animation-assertions.mjs'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const { page, errors, click, set, seek, download, output } = await openWorkbench(browser)
  await click('[data-plate=concentric-circles]')
  await click('#start')
  await click('[data-keyframe=radius]')
  await set('#frames', 7)
  await set('#fps', 10)
  await page.selectOption('#ease', 'smooth')
  await seek(6)
  const radius = 'input[type=number][data-key=radius]'
  await set(radius, 300)
  await set('#frames', 3)
  assert.equal(await page.inputValue('#frames'), '7')
  await click('#undo')
  assert.equal(await page.inputValue(radius), '600')
  await click('#redo')
  await click('#tabs button:nth-child(2)')
  await click('[data-op=new]')
  await click('[data-pick=waves]')
  await click('[data-keyframe=opacity]')
  await seek(0)
  await set('input[type=number][data-key=opacity]', 0)
  await click('#play')
  await page.waitForFunction(() => Number(document.querySelector('#frame').value) > 0)
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event('blur')))
  await page.waitForSelector('#play[aria-pressed=false]')
  await click('#play')
  await page.waitForSelector('#play[aria-pressed=true]')
  await page.focus('#output')
  await page.keyboard.press('Enter')
  await page.waitForSelector('#export[open]')
  assert.equal(await page.getAttribute('#play', 'aria-pressed'), 'false')
  await click('#closeExport')
  assert.equal(await page.getAttribute('#modes button:last-child', 'aria-pressed'), 'true')
  await page.waitForSelector('#recovery[data-state=saved]')
  const project = await download('#save')
  assert.equal(JSON.parse(project).version, 2)
  const plate = await output('JSON')
  assert.equal(JSON.parse(plate).version, 2)
  await page.reload()
  await page.waitForSelector('#recovery[data-state=restored]')
  await click('#start')
  assert.deepEqual(await download('#save'), project)
  assert.deepEqual(await output('JSON'), plate)
  await click('#modes button:last-child')
  const zip = unzip(await output('ZIP'))
  assert.equal(zip.length, 7)
  const animation = await output('APNG')
  await compareAnimation(page, zip, animation, 10)
  for (let i = 0; i < 7; i++) {
    await seek(i)
    const t = i / 6
    const r = Number(
      await page
        .locator('#board [data-generator=concentric-circles] circle')
        .last()
        .getAttribute('r'),
    )
    assert.ok(Math.abs(r - (240 - 120 * t * t * (3 - 2 * t))) < 1e-8)
    assert.ok(
      Math.abs(Number(await page.getAttribute('#board [data-generator=waves]', 'opacity')) - t) <
        1e-8,
    )
    assert.deepEqual(await output('PNG'), zip[i])
  }
  await seek(3)
  assert.equal(JSON.parse(await output('PARAMS')).parameters.opacity, 50)
  await click('#output')
  await page.selectOption('#format', 'APNG')
  await set('#width', 4097)
  assert.ok(await page.isDisabled('#download'))
  await set('#width', 1600)
  // Cancel synchronously, before the first asynchronous PNG finishes.
  await page.evaluate(() => {
    document.querySelector('#download').click()
    document.querySelector('#closeExport').click()
  })
  await page.waitForFunction(() => document.querySelector('#result').textContent.includes('已取消'))
  await click('#closeExport')
  await click('#expand-time')
  for (const width of [320, 390, 760, 961, 1080, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(
      await page.evaluate(() =>
        ['#timeline', '.track', '.timing', '.transport'].every((s) => {
          const el = document.querySelector(s)
          return el.clientWidth >= el.scrollWidth
        }),
      ),
      String(width),
    )
  }
  await click('#back')
  await click('[data-plate=radial-array]')
  await click('#start')
  await click('[data-keyframe=count]')
  await set('#frames', 3)
  await seek(2)
  await set('input[type=number][data-key=count]', 24)
  await set('input[type=number][data-key=step]', 7.5)
  await click('[data-keyframe=step]')
  await page.waitForSelector('#recovery[data-state=saved]')
  const ring = await download('#save')
  assert.equal(JSON.parse(ring).version, 4)
  await page.reload()
  await page.waitForSelector('#recovery[data-state=restored]')
  await click('#start')
  assert.deepEqual(await download('#save'), ring)
  const frames = unzip(await output('ZIP'))
  assert.equal(frames.length, 3)
  await compareAnimation(page, frames, await output('APNG'), 24)
  for (const [frame, bytes] of frames.entries()) {
    await seek(frame)
    const { parameters } = JSON.parse(await output('PARAMS'))
    assert.equal(parameters.count, 48 - frame * 12)
    assert.equal(parameters.step, 7.5)
    assert.deepEqual(await output('PNG'), bytes)
  }
  assert.deepEqual(errors, [])
  log(
    'Window blur, 3 fixed-step frames and 7 animated frames: SVG preview geometry, PNG bytes, ZIP and decoded APNG, timing, history, recovery, cancellation and layout passed',
  )
} finally {
  await browser.close()
}
