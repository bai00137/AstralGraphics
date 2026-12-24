/* global HTMLCanvasElement */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openWorkbench } from './qa-workbench.mjs'
import { runQa } from './qa-report.mjs'
import { startCircles } from './project-sample.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
await runQa('png-preview', {}, async (report) => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const { page, errors, click, set, download } = await openWorkbench(browser)
    await startCircles(page)
    await click('#output')
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob
      globalThis.encodes = []
      HTMLCanvasElement.prototype.toBlob = function (done, ...args) {
        globalThis.encodes.push([this.width, this.height])
        if (globalThis.encodes.length === 2) return done(null)
        return original.call(this, done, ...args)
      }
    })
    await page.selectOption('#format', 'PNG')
    const count = () => page.evaluate(() => globalThis.encodes.length)
    assert.equal(await count(), 1)
    const first = await download('#download')
    assert.equal(await count(), 1)
    await click('#output')
    assert.equal(await count(), 2)
    assert.deepEqual(await download('#download'), first)
    assert.equal(await count(), 3)
    await click('#output')
    await set('#width', 320)
    await set('#height', 240)
    await page.selectOption('#scale', '2')
    const changed = await download('#download')
    assert.equal(changed.readUInt32BE(16), 640)
    assert.equal(changed.readUInt32BE(20), 480)
    report.encodes = await page.evaluate(() => globalThis.encodes)
    assert.deepEqual(report.encodes, [...Array(4).fill([1600, 1600]), [640, 480]])
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
