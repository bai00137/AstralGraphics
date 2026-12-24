/* global URL,window,localStorage */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    if (!window.AudioContext) return
    window.contexts = window.starts = 0
    window.AudioContext = class extends window.AudioContext {
      constructor(...args) {
        super(...args)
        window.contexts++
      }
    }
    for (const type of [window.OscillatorNode, window.AudioBufferSourceNode]) {
      const start = type.prototype.start
      type.prototype.start = function (...args) {
        start.apply(this, args)
        window.starts++
      }
    }
  })
  const toggle = 'button.sound-toggle'
  const state = async (enabled) => {
    const values = await page
      .locator(toggle)
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-pressed')))
    assert.deepEqual(values, [String(enabled), String(enabled)])
  }
  const starts = () => page.evaluate(() => window.starts)
  async function hear(selector) {
    const before = await starts()
    await page.click(selector)
    await page.waitForFunction((n) => window.starts > n, before)
    await page.waitForTimeout(300)
  }
  await page.goto(new URL('../prototypes/v003-motion/index.html', import.meta.url).href)
  await state(false)
  await page.click('#next')
  assert.equal(await page.evaluate(() => window.contexts), 0)
  await hear('#atlas ' + toggle)
  await state(true)
  assert.equal(await page.evaluate(() => localStorage.getItem('ag3-sound')), 'on')
  await page.reload()
  await state(true)
  assert.equal(await page.evaluate(() => window.contexts), 0)
  await hear('#next')
  await hear('#start')
  await hear('#back')
  await hear('#start')
  const [download] = await Promise.all([page.waitForEvent('download'), hear('#save')])
  assert.match(download.suggestedFilename(), /\.json$/)
  await page.click('#studio ' + toggle)
  await state(false)
  const before = await starts()
  await page.click('#back')
  await page.click('#next')
  await page.waitForTimeout(300)
  assert.equal(await starts(), before)
  assert.equal(await page.evaluate(() => localStorage.getItem('ag3-sound')), 'off')
  await page.addInitScript(() => {
    window.AudioContext = window.webkitAudioContext = undefined
  })
  await page.reload()
  const button = page.locator('#atlas ' + toggle)
  assert.equal(await button.isDisabled(), true)
  await page.click('#next')
  assert.equal(await page.textContent('#count'), '02 / 08')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
