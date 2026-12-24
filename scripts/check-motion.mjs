/* global URL,document */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch({ channel: 'msedge' })
try {
  const errors = []
  const page = async (w = 1440, h = 900) => {
    const p = await b.newPage({
      viewport: { width: w, height: h },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(5000)
    p.on('pageerror', (e) => errors.push(e.stack))
    await p.goto(new URL('../prototypes/v003-motion/index.html', import.meta.url).href)
    return p
  }
  {
    const p = await page()
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    const click = (s) => p.click(s),
      text = (s) => p.textContent(s),
      wait = (t) => p.waitForTimeout(t)
    await click('#prev')
    assert.equal(await text('#count'), '08 / 08')
    await p.keyboard.press('ArrowRight')
    assert.equal(await text('#count'), '01 / 08')
    await p.mouse.move(940, 412)
    await p.mouse.wheel(0, -100)
    await wait(140)
    await click('#start')
    await wait(800)
    const param = (k) => 'input[type=number][data-key=' + k + ']'
    assert.equal(await p.inputValue(param('n')), '49')
    await p.fill(param('r'), '520')
    await p.keyboard.press('Enter')
    await click('#back')
    await click('#next')
    await click('#start')
    await wait(800)
    await p.fill(param('v'), '92')
    await p.keyboard.press('Enter')
    await click('#back')
    await click('#prev')
    await click('#start')
    await wait(710)
    assert.equal(await p.inputValue(param('n')), '49')
    assert.equal(await p.inputValue(param('r')), '520')
    await click('#undo')
    assert.equal(await p.inputValue(param('r')), '600')
    await click('#redo')
    await click('#back')
    await click('#next')
    await click('#start')
    await wait(750)
    assert.equal(await p.inputValue(param('v')), '92')
    await click('#back')
    for (let k = 0; k < 8; k++) {
      await p.evaluate(() => document.querySelector('#next').click())
      assert.ok(await p.evaluate(() => document.getAnimations().length > 0))
    }
    await wait(800)
    assert.equal(await p.locator('.ghost,.outgoing').count(), 0)
    await p.selectOption('#atlas select', 'light')
    await click('#prev')
    assert.equal(await p.evaluate(() => document.body.dataset.motion), 'light')
    await p.selectOption('#atlas select', 'off')
    await click('#next')
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
    await p.selectOption('#atlas select', 'full')
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await click('#next')
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
    const m = await page(390, 844)
    const c = await m.context().newCDPSession(m)
    for (const [type, x] of [
      ['touchStart', 300],
      ['touchMove', 178],
      ['touchMove', 90],
      ['touchEnd', 0],
    ])
      await c.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 420 }] : [] })
    await m.waitForTimeout(130)
    assert.equal(await m.textContent('#count'), '02 / 08')
  }
  {
    const p = await page()
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    const click = (s) => p.click(s),
      wait = (t) => p.waitForTimeout(t)
    await click('#next')
    await click('#start')
    await wait(800)
    await p.fill('input[type=number][data-key=r]', '453')
    await click('#back')
    await click('#prev')
    await click('#start')
    await wait(780)
    await click('[data-pick="1"]')
    await click('#focus')
    await wait(410)
    await click('#focus')
    await wait(440)
    await click('#modes button:nth-child(2)')
    await wait(460)
    await click('#modes button:nth-child(3)')
    await click('#theme')
    await click('[data-star="1"]')
    await click('#output')
    await wait(330)
    await click('#closeExport')
    await click('#back')
    await wait(780)
    assert.equal(await p.textContent('#count'), '01 / 08')
    await click('#next')
    await click('#start')
    await wait(740)
    assert.equal(await p.inputValue('input[type=number][data-key=r]'), '453')
    assert.equal(await p.locator('.ghost').count(), 0)
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
