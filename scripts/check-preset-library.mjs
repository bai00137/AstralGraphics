/* global localStorage,document */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { log } from 'node:console'
import { html } from './qa-report.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (selector) => page.click(selector)
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('ag-web-presets-v2')))
  await page.goto(html.href)
  await click('#start')
  await click('#preset')
  await click('[data-rename="0"]')
  await page.fill('#preset-name', '晚星')
  await page.press('#preset-name', 'Enter')
  await click('[data-favorite="0"]')
  await click('[data-copy-preset="0"]')
  await click('#preset-favorites')
  assert.equal(await page.locator('[data-use]').count(), 1)
  await click('#preset-favorites')
  await page.fill('#preset-search', '副本')
  assert.deepEqual(
    await page.locator('[data-use]').evaluateAll((items) => items.map((item) => item.dataset.use)),
    ['1'],
  )
  await page.fill('#preset-search', '')
  await page.screenshot({ path: 'dist/library11.png' })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    click('[data-export-preset="0"]'),
  ])
  const buffer = await readFile(await download.path())
  const original = JSON.parse(buffer.toString())
  assert.equal(original.name, '晚星')
  assert.equal(original.format, 'astralgraphics.preset')
  assert.equal(original.favorite, undefined)
  assert.equal(download.suggestedFilename(), 'AstralGraphics.agpreset')
  await writeFile('dist/web11.agpreset', buffer)
  await click('[data-remove="1"]')
  const upload = (bytes) =>
    page.setInputFiles('#preset-file', {
      name: '星.agpreset',
      mimeType: 'application/json',
      buffer: bytes,
    })
  await upload(Buffer.from('{}'))
  await page.waitForFunction(() => document.querySelector('#preset-file').value === '')
  assert.equal((await saved()).length, 1)
  await upload(buffer)
  await page.waitForSelector('[data-use="1"]')
  assert.deepEqual(await saved(), [
    { name: '晚星', file: original.file, favorite: true },
    { name: '晚星 · 2', file: original.file, favorite: false },
  ])
  await page.reload()
  await click('#start')
  await page.getByRole('button', { name: '预设', exact: true }).click()
  await page.waitForSelector('[data-favorite="0"][aria-pressed="true"]')
  if (process.argv[2]) {
    const native = await readFile(process.argv[2])
    await upload(native)
    await page.waitForSelector('[data-use="2"]')
    const [again] = await Promise.all([
      page.waitForEvent('download'),
      click('[data-export-preset="2"]'),
    ])
    assert.deepEqual(await readFile(await again.path()), native)
    log('Native preset web roundtrip passed')
  }
  await click('[data-use="1"]')
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [430, 932],
  ]) {
    const narrow = await browser.newPage({
      offline: true,
      viewport: { width, height },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    narrow.on('pageerror', (e) => errors.push(e.message))
    narrow.setDefaultTimeout(6500)
    await narrow.addInitScript(
      (file) => localStorage.setItem('ag-web-presets', JSON.stringify(Array(36).fill(file))),
      original.file,
    )
    await narrow.goto(html.href)
    await narrow.tap('#start')
    await narrow.tap('#tree')
    await narrow.getByRole('button', { name: '预设', exact: true }).tap()
    const last = narrow.locator('[data-use="35"] img')
    assert.equal(await narrow.locator('[data-use]').count(), 36)
    assert.equal(await last.getAttribute('src'), null)
    await last.scrollIntoViewIfNeeded()
    await narrow.waitForSelector('[data-use="35"] img[src]')
    await last.evaluate((el) => el.decode())
    assert.equal(
      await last.getAttribute('src'),
      await narrow.getAttribute('[data-use="0"] img', 'src'),
    )
    await narrow.tap('[data-rename="35"]')
    await narrow.fill('#preset-name', '长名称示例'.repeat(8))
    await narrow.tap('.personal form button[type=submit]')
    await narrow.tap('[data-favorite="35"]')
    await narrow.tap('#preset-favorites')
    assert.equal(await narrow.locator('[data-use]').count(), 1)
    assert.ok(
      await narrow
        .locator('#library')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
        ),
    )
    await narrow.tap('[data-copy-preset="35"]')
    await narrow.waitForSelector('[data-use="36"] img[src]')
    await narrow.close()
    log('Preset touch, legacy migration and deferred previews passed', width, height)
  }
  assert.deepEqual(errors, [])
  log('Personal preset library and .agpreset round trip passed')
} finally {
  await browser.close()
}
