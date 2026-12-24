/* global ImageDecoder, atob */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { html, runQa, sha256 } from './qa-report.mjs'
import { openWorkbench } from './qa-workbench.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
// The original user files remain local. Pin both inputs and the 0.9 software export.
const samples = {
  contours: {
    project: '70b2843432c9cdf370e03fe594a2e2e2eab7127089a483e6c8b104d16a73ec7b',
    original: '819f7a5fcea3d9d4425fabc90399a6880696a4dfc9f579b5b49597a830c092fe',
    release10: 'd2b9fb3e588bf0245f8c7fea8de71b597aaab5645e3637bcdcb2611a2b6fbbb8',
    software09: '32bfa173dd25111b07421158132c6b1ccebc8eedb88cf15d53ce12ff0a15b20f',
  },
  linked: {
    project: '7dbb61429719186e8c5f8946fb7a322ae2bfd046de152f29f8aa14fdd5a65f9f',
    original: '3820a5de3a2c486fbedbb2b245bbe10e038d0ac738ac4c8a79767886fd75a5eb',
    release10: 'c33636e1f436fe5b73e0142b0a555d72865ba3d287ffd462011af41d2cd4c1c1',
    software09: 'bc0c475f08984a9f968c53d830eeb474e61750bd658ad919fae6c7faf08f2b2f',
  },
}

async function measure(files) {
  const decoders = files.map(
    (data) =>
      new ImageDecoder({
        type: 'image/png',
        data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
      }),
  )
  async function decode(decoder, frameIndex) {
    const { image } = await decoder.decode({ frameIndex })
    try {
      if (
        image.codedWidth !== 480 ||
        image.codedHeight !== 480 ||
        !['RGBA', 'BGRA'].includes(image.format)
      )
        throw Error('Wrong frame dimensions or format')
      const pixels = new Uint8Array(image.allocationSize())
      await image.copyTo(pixels)
      return { pixels, duration: image.duration }
    } finally {
      image.close()
    }
  }
  try {
    for (const d of decoders) {
      await d.tracks.ready
      if (d.tracks.selectedTrack.frameCount !== 48) throw Error('Wrong frame count')
    }
    let peakAlphaDifference = 0
    for (let frame = 0; frame < 48; frame++) {
      const [a, b] = await Promise.all(decoders.map((d) => decode(d, frame)))
      if (a.duration !== b.duration || Math.abs(b.duration - 1000000 / 24) > 1000)
        throw Error('Wrong delay at ' + frame)
      let delta = 0,
        total = 0
      for (let i = 3; i < a.pixels.length; i += 4) {
        delta += Math.abs(a.pixels[i] - b.pixels[i])
        total += Math.max(a.pixels[i], b.pixels[i])
      }
      if (!total) throw Error('Empty frame ' + frame)
      peakAlphaDifference = Math.max(peakAlphaDifference, delta / total)
    }
    return peakAlphaDifference
  } finally {
    for (const d of decoders) d.close()
  }
}

await runQa('history', { results: [] }, async (report, save) => {
  for (const args of [[], ['--disable-gpu']]) {
    const browser = await chromium.launch({ channel: 'msedge', args })
    try {
      report.edge = browser.version()
      for (const [name, sample] of Object.entries(samples)) {
        const path = 'dist/' + name + '.astralgraphics'
        const project = await readFile(path)
        const original = await readFile('dist/' + name + '.apng')
        assert.equal(sha256(project), sample.project)
        assert.equal(sha256(original), sample.original)
        const { page, click, download, set, errors } = await openWorkbench(browser)
        page.setDefaultTimeout(60000)
        await click('#start')
        page.once('dialog', (d) => d.accept())
        await page.setInputFiles('#json', path)
        await page.waitForSelector('#board [data-generator=contours]')
        assert.ok(project.equals(await download('#save')), name + ' project roundtrip')
        await click('#output')
        await page.selectOption('#format', 'APNG')
        await set('#width', 480)
        await set('#height', 480)
        const apng = await download('#download')
        if (name === 'linked' && !args.length) {
          // Reject worker creation and verify both in-flight snapshots are
          // redrawn from their own samples, even after the canvas has advanced.
          await page.evaluate(() => {
            globalThis.attempts = 0
            globalThis.Worker = class {
              constructor() {
                globalThis.attempts++
                throw Error('worker unavailable')
              }
            }
          })
          await click('#output')
          await set('#width', 480)
          await set('#height', 480)
          const fallback = await download('#download')
          assert.ok((await page.evaluate(() => globalThis.attempts)) > 0)
          assert.equal(sha256(fallback), sha256(apng))
          report.workerFallback = true
        }
        const peakAlphaDifference = await page.evaluate(
          measure,
          [original, apng].map((b) => b.toString('base64')),
        )
        const cpu = await readFile('dist/' + name + '-cpu.apng')
        assert.equal(sha256(cpu), sample.software09)
        const coverageDelta = await page.evaluate(
          measure,
          [cpu, apng].map((b) => b.toString('base64')),
        )
        report.results.push({
          args,
          name,
          sha256: sha256(apng),
          peakAlphaDifference,
          coverageDelta,
        })
        await save()
        assert.deepEqual(errors, [])
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
  assert.equal(sha256(await readFile(html)), report.sha256, 'offline build changed')
  for (const row of report.results) {
    assert.equal(row.coverageDelta, 0, row.name + ' 0.9 software alpha mask')
    assert.equal(row.sha256, samples[row.name].release10, row.name + ' 1.0 RGBA export')
  }
})
