/* global document, Event, performance, requestAnimationFrame */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { runQa } from './qa-report.mjs'
import { openWorkbench } from './qa-workbench.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
await runQa('dense', { rows: [] }, async (report) => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const { page, click, errors } = await openWorkbench(browser)
    await click('#start')
    for (const id of ['halftone', 'ascii', 'terrain']) {
      await click('[data-pick="' + id + '"]')
      await page.waitForSelector('#board [data-generator="' + id + '"]')
      const row = await page.evaluate(async () => {
        const field = document.querySelector('#params input[type=range][data-key=count]')
        const layer = document.querySelector('#board [data-active=true]')
        const max = Number(field.max)
        const seen = new Map(),
          samples = []
        for (const count of [
          max,
          max - 2,
          max,
          max - 1,
          max,
          max - 3,
          max - 4,
          max - 3,
          max - 2,
          max - 1,
          max,
        ]) {
          await new Promise(requestAnimationFrame)
          const start = performance.now()
          field.value = String(count)
          field.dispatchEvent(new Event('input', { bubbles: true }))
          await Promise.resolve()
          const width = layer.getBBox().width
          samples.push(performance.now() - start)
          if (width <= 0 || Number(layer.dataset.count) !== count) throw Error('stale preview')
          const svg = layer.innerHTML
          if (seen.has(count) && seen.get(count) !== svg)
            throw Error('inconsistent preview on reversal')
          seen.set(count, svg)
          field.dispatchEvent(new Event('change', { bubbles: true }))
        }
        return {
          max,
          samples,
          unique: new Set(seen.values()).size,
          shapes: layer.childElementCount,
        }
      })
      assert.equal(row.unique, 5)
      report.rows.push({ id, ...row })
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
