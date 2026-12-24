/* global document, innerWidth, innerHeight, devicePixelRatio */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { log } from 'node:console'
import { html, runQa } from './qa-report.mjs'

const { webkit } = createRequire(import.meta.url)('playwright')

// Windows WebKit may consume screen pixels for taps. Measure once on an
// empty page, before loading the app, so a layout defect cannot bias the test.
async function calibrate(page) {
  await page.setContent('<button style="position:fixed;inset:0">test</button>')
  await page.evaluate(() => {
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isTrusted && e.pointerType === 'touch') globalThis.probe = [e.clientX, e.clientY]
      },
      { once: true },
    )
  })
  await page.touchscreen.tap(160, 240)
  await page.waitForFunction(() => globalThis.probe)
  const [x, y] = await page.evaluate(() => globalThis.probe)
  const dpi = await page.evaluate(() => devicePixelRatio)
  const scale = Math.abs(x - 160) < 1 ? 1 : dpi
  assert.ok(Math.abs(x * scale - 160) < 2 && Math.abs(y * scale - 240) < 2)
  return { dpi, scale }
}

async function tap(page, selector, scale) {
  const target = page.locator(selector)
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  assert.ok(box, selector)
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  assert.ok(
    await target.evaluate((el, [cx, cy]) => el.contains(document.elementFromPoint(cx, cy)), [x, y]),
    selector,
  )
  await target.evaluate((el) => {
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isTrusted && e.pointerType === 'touch') globalThis.tapped = el
      },
      { once: true },
    )
    globalThis.tapped = null
  })
  const handle = await target.elementHandle()
  await page.touchscreen.tap(Math.round(x * scale), Math.round(y * scale))
  assert.ok(await handle.evaluate((el) => el === globalThis.tapped), selector)
  await handle.dispose()
}

await runQa('touch', { cases: [] }, async (report, save) => {
  const browser = await webkit.launch()
  try {
    report.engine = browser.version()
    for (const [width, height] of [
      [390, 844],
      [360, 640],
      [430, 932],
    ]) {
      const errors = []
      const page = await browser.newPage({
        hasTouch: true,
        reducedMotion: 'reduce',
        viewport: { width, height },
      })
      page.setDefaultTimeout(10000)
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route(/^https?:/, (route) => {
        errors.push('External request')
        return route.abort()
      })
      const { dpi, scale } = await calibrate(page)
      const ratio = (await page.evaluate(() => innerHeight)) === height ? 1 : dpi
      await page.setViewportSize({
        width: Math.round(width * ratio),
        height: Math.round(height * ratio),
      })
      await page.goto(html.href)
      await page.waitForSelector('#recovery[data-state=ready]')
      assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height])
      const shot = async (name) => {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        assert.ok(overflow <= 1, 'Horizontal overflow ' + overflow)
        await page.screenshot({ path: 'dist/touch-' + width + '-' + name + '.png' })
      }
      const press = (s) => tap(page, s, scale)
      await shot('atlas')
      await press('#next')
      assert.equal(await page.textContent('#count'), '02 / 22')
      await press('#prev')
      assert.equal(await page.textContent('#count'), '01 / 22')
      await press('#start')
      await page.waitForSelector('#board')
      await shot('studio')
      await press('#panel')
      await page.waitForSelector('#right')
      await press('#tree')
      await page.waitForSelector('#left')
      assert.ok(await page.isHidden('#right'))
      await press('[data-pick=hud-lines]')
      await page.waitForSelector('#left', { state: 'hidden' })
      await press('#panel')
      assert.equal(await page.inputValue('input[type=number][data-key=bend]'), '34')
      await shot('panel')
      assert.deepEqual(errors, [])
      await page.close()
      report.cases.push({ width, height, dpi, scale })
      await save()
      log('PASS', width, height, dpi, scale)
    }
  } finally {
    await browser.close()
  }
})
