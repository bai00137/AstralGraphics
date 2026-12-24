/* global document */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { html, runQa, sha256 } from './qa-report.mjs'
import { readFile } from 'node:fs/promises'
import { log } from 'node:console'
import process from 'node:process'
import { compareAnimation, unzip } from './animation-assertions.mjs'

import {
  setNumber,
  startCircles,
  animateRadius,
  linkCount,
  assertLinkedProject,
} from './project-sample.mjs'
const { chromium, webkit, firefox } = createRequire(import.meta.url)('playwright')

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)])
  return readFile(await file.path())
}

async function projects(page) {
  await startCircles(page)
  const versions = [await download(page, '#save')]
  await animateRadius(page)
  versions.push(await download(page, '#save'))
  await linkCount(page)
  versions.push(await download(page, '#save'))
  assert.deepEqual(
    versions.map((data) => JSON.parse(data).version),
    [1, 2, 3],
  )
  assertLinkedProject(versions[2])
  return versions
}

async function verify(page, versions, decoder) {
  await page.click('#start')
  const circles = page.locator('#board [data-generator=concentric-circles] circle')
  for (const [i, buffer] of versions.entries()) {
    await Promise.all([
      page.waitForEvent('dialog').then(async (d) => {
        assert.equal(d.type(), 'confirm')
        await d.accept()
      }),
      page.setInputFiles('#json', {
        name: '测试' + i + '.astralgraphics',
        mimeType: 'application/json',
        buffer,
      }),
    ])
    await page.waitForFunction(
      (name) => document.querySelector('#status').textContent.includes(name),
      '测试' + i + '.astralgraphics',
    )
    assert.deepEqual(await download(page, '#save'), buffer)
    if (i) await setNumber(page, '#frame', 3)
    assert.equal(await circles.count(), i === 2 ? 14 : 18)
    assert.equal(Number(await circles.last().getAttribute('r')), i ? 140 : 240)
  }
  await page.waitForSelector('#recovery[data-state=saved]')
  await page.reload()
  await page.waitForSelector('#recovery[data-state=restored]')
  await page.click('#start')
  assert.equal(await circles.count(), 24)
  assert.deepEqual(await download(page, '#save'), versions[2])
  const output = async (format) => {
    await page.click('#output')
    await page.selectOption('#format', format)
    await setNumber(page, '#width', 320)
    await setNumber(page, '#height', 320)
    return download(page, '#download')
  }
  const still = await output('PNG')
  const sequence = unzip(await output('ZIP'))
  const apng = await output('APNG')
  assert.equal(sequence.length, 4)
  assert.deepEqual(sequence[0], still)
  assert.notDeepEqual(sequence[3], still)
  await compareAnimation(decoder, sequence, apng, 24)
  await page.click('#output')
  await page.selectOption('#format', 'BATCH')
  await setNumber(page, '#width', 320)
  await setNumber(page, '#height', 320)
  await page.fill('#batch-name', '星环')
  const batch = unzip(await download(page, '#download'), ['星环@1x.png', '星环@2x.png', '星环.svg'])
  assert.deepEqual(batch[0], still)
  assert.equal(batch[1].readUInt32BE(16), 640)
  assert.match(batch[2].toString(), /<svg /)
  await page.click('#preset')
  const preset = await download(page, '[data-export-preset="0"]')
  assert.equal(JSON.parse(preset).format, 'astralgraphics.preset')
  await page.setInputFiles('#preset-file', {
    name: '环.agpreset',
    mimeType: 'application/json',
    buffer: preset,
  })
  await page.waitForSelector('[data-use="1"]')
  assert.deepEqual(await download(page, '#save'), versions[2])
  await page.click('#tabs button:nth-child(2)')
  await page.click('[data-op=copy]')
  if ((await page.getAttribute('#expand-time', 'aria-expanded')) === 'false')
    await page.click('#expand-time')
  await setNumber(page, '#frames', 24)
  let workers = 0
  page.on('worker', () => workers++)
  const multi = await output('APNG')
  await page.evaluate(() => {
    globalThis.Worker = undefined
  })
  const serial = unzip(await output('ZIP'))
  assert.equal(serial.length, 24)
  await compareAnimation(decoder, serial, multi, 24)
  return {
    workers,
    png: still.length,
    apng: apng.length,
    batch: batch.length,
    preset: preset.length,
  }
}

const options = { reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } }
const open = async (browser, errors, engine) => {
  const p = await browser.newPage({ ...options, offline: engine !== 'webkit' })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route(/^https?:/, (route) => {
    errors.push('External request')
    return route.abort()
  })
  await p.goto(html.href)
  await p.waitForSelector('#recovery[data-state=ready]')
  return p
}
await runQa('compatibility', { engines: [] }, async (report, save) => {
  const edge = await chromium.launch({ channel: 'msedge' })
  const launchers = {
    msedge: () => edge,
    chrome: () => chromium.launch({ channel: 'chrome' }),
    webkit: () => webkit.launch(),
    firefox: () => firefox.launch(),
  }
  try {
    const errors = []
    const decoder = await open(edge, errors, 'msedge')
    const versions = await projects(decoder)
    report.projects = versions.map(sha256)
    for (const engine of new Set([...Object.keys(launchers), ...process.argv.slice(2)])) {
      assert.ok(Object.hasOwn(launchers, engine), 'Unknown engine ' + engine)
      report.checking = engine
      await save()
      const browser = await launchers[engine]()
      try {
        log('Checking', engine, browser.version())
        const page = await open(browser, errors, engine)
        const sizes = await verify(page, versions, decoder)
        await page.close()
        assert.deepEqual(errors, [])
        report.engines.push({ engine, version: browser.version(), ...sizes })
        delete report.checking
        log('PASS', engine, sizes)
      } finally {
        if (browser !== edge) await browser.close()
      }
    }
  } finally {
    await edge.close()
  }
})
