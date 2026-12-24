import { readFile } from 'node:fs/promises'
import { html } from './qa-report.mjs'

export async function setNumber(page, selector, value) {
  await page.fill(selector, String(value))
  await page.locator(selector).blur()
}

export async function openWorkbench(browser) {
  const page = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(7000)
  const click = (s) => page.click(s)
  const set = (selector, value) => setNumber(page, selector, value)
  const seek = (i) => set('#frame', i)
  async function download(s) {
    const [file] = await Promise.all([page.waitForEvent('download'), click(s)])
    return readFile(await file.path())
  }
  async function output(format) {
    await click('#output')
    await page.selectOption('#format', format)
    if (['PNG', 'ZIP', 'APNG'].includes(format)) {
      await set('#width', 320)
      await set('#height', 320)
    }
    return download('#download')
  }
  await page.goto(html.href)
  await page.waitForSelector('#recovery[data-state=ready]')
  return { page, errors, click, set, seek, download, output }
}
