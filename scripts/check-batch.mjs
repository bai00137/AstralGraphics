/* global document, PointerEvent, Event */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openWorkbench } from './qa-workbench.mjs'
import { runQa } from './qa-report.mjs'
import { unzip } from './animation-assertions.mjs'
import { startCircles, animateRadius } from './project-sample.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
await runQa('batch', { files: [] }, async (report) => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const { page, errors, click, set, download } = await openWorkbench(browser)
    await startCircles(page)
    await page.evaluate(() => {
      const slider = document.querySelector('input[type=range][data-key=count]')
      slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      for (const v of [19, 23, 24]) {
        slider.value = String(v)
        slider.dispatchEvent(new Event('input', { bubbles: true }))
      }
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    assert.equal(
      await page.locator('#board [data-generator=concentric-circles] circle').count(),
      24,
    )
    await page.keyboard.press('Control+z')
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#board [data-generator=concentric-circles] circle').length ===
        18,
    )
    await animateRadius(page)
    await click('#output')
    await page.selectOption('#format', 'BATCH')
    await page.fill('#batch-name', '../unsafe')
    assert.ok(await page.isDisabled('#download'))
    await page.fill('#batch-name', '星环')
    await page.check('[data-batch="4"]')
    await set('#width', 2049)
    assert.ok(await page.isDisabled('#download'))
    await set('#width', 320)
    await set('#height', 240)
    await page.screenshot({ path: 'dist/batch11.png' })
    const names = ['星环@1x.png', '星环@2x.png', '星环@4x.png', '星环.svg']
    let downloads = 0
    page.on('download', () => downloads++)
    await page.evaluate(() => {
      document.querySelector('#download').click()
      document.querySelector('#closeExport').click()
    })
    await page.waitForFunction(() =>
      document.querySelector('#result').textContent.includes('已取消'),
    )
    const entries = unzip(await download('#download'), names)
    assert.equal(downloads, 1)
    for (const [i, n] of [1, 2, 4, 0].entries()) {
      await click('#output')
      await page.selectOption('#format', n ? 'PNG' : 'SVG')
      await set('#width', 320)
      await set('#height', 240)
      if (n) await page.selectOption('#scale', String(n))
      const data = await download('#download')
      assert.ok(entries[i].equals(data), names[i])
      report.files.push({ name: names[i], bytes: data.length })
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
