/* global document, requestAnimationFrame, performance */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { log } from 'node:console'
import { openWorkbench } from './qa-workbench.mjs'
import { runQa } from './qa-report.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
await runQa('timeline11', { widths: [] }, async (report) => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const { page, errors, click, seek, set, download } = await openWorkbench(browser)
    await click('[data-plate=concentric-circles]')
    await click('#start')
    await click('[data-keyframe=radius]')
    await set('#frames', 11)
    await page.selectOption('#ease', 'smooth')
    await click('#copy-key')
    await seek(4)
    await click('#paste-key')
    assert.equal(await page.inputValue('#ease'), 'smooth')
    assert.ok(await page.isDisabled('#paste-key'))
    await click('.jump[title^=上]')
    assert.equal(await page.inputValue('#frame'), '0')
    await click('.jump[title^=下]')
    assert.equal(await page.inputValue('#frame'), '4')
    const point = await page.locator('[data-frame="4"]').boundingBox()
    const ticks = await page.locator('.ticks').boundingBox()
    const y = point.y + point.height / 2
    await page.mouse.move(point.x + point.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(ticks.x + ticks.width * 0.7, y, { steps: 4 })
    await page.mouse.up()
    assert.equal(await page.inputValue('#frame'), '7')
    await click('#undo')
    await page.waitForSelector('[data-frame="4"]')
    await click('#redo')
    await page.waitForSelector('[data-frame="7"]')
    const project = await download('#save')
    await page.selectOption('#time-zoom', '4')
    await seek(10)
    assert.ok(await page.locator('.viewport').evaluate((el) => el.scrollLeft > 0))
    await set('#loop-start', 2)
    await set('#loop-end', 4)
    await set('#loop-end', 1)
    assert.equal(await page.inputValue('#loop-end'), '4')
    await click('#play')
    const frames = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const seen = new Set()
          const start = performance.now()
          function read() {
            seen.add(Number(document.querySelector('#frame').value))
            if (performance.now() - start < 750) requestAnimationFrame(read)
            else resolve([...seen])
          }
          read()
        }),
    )
    await click('#play')
    assert.ok(frames.length >= 2 && frames.every((f) => f >= 2 && f <= 4), String(frames))
    report.observed = frames
    await click('#loop-all')
    assert.equal(await page.inputValue('#loop-start'), '0')
    assert.equal(await page.inputValue('#loop-end'), '10')
    assert.deepEqual(await download('#save'), project)
    await page.selectOption('#time-zoom', '1')
    await page.waitForSelector('#status.notice', { state: 'detached' })
    await click('[data-frame="7"]')
    assert.equal(await page.inputValue('#frame'), '7')
    for (const width of [320, 390, 960, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      assert.ok(
        await page.locator('#timeline').evaluate((el) => el.scrollWidth <= el.clientWidth),
        String(width),
      )
      await page.screenshot({ path: 'dist/time11-' + width + '.png' })
      report.widths.push(width)
    }
    assert.deepEqual(errors, [])
    log('Key copy/paste, drag, undo, redo, jumps, preview interval, zoom and narrow layout passed')
  } finally {
    await browser.close()
  }
})
