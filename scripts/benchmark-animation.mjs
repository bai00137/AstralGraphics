/* global URL, document, performance, PerformanceObserver, HTMLCanvasElement, Blob */
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { log } from 'node:console'
import assert from 'node:assert/strict'
import { html, runQa, sha256 } from './qa-report.mjs'
import { setNumber } from './qa-workbench.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const baseline = new URL('../dist/AstralGraphics-1.0.0.html', import.meta.url)
const inputs = [
  ['circles', 480, 12, 7],
  ['background', 1080, 48, 3],
  ['linked', 480, 48, 3],
  ['long', 320, 240, 3],
]

// Sample only renderer processes belonging to this isolated Edge instance.
// Private bytes include native allocations. The GPU process is deliberately excluded.
const watcher = `
import sys,time,psutil,threading
p=[psutil.Process(int(i)) for i in sys.argv[1:]]
def memory():
    return sum(getattr(m.memory_info(),'private',m.memory_info().rss) for m in p)
done=threading.Event()
def stop():
    sys.stdin.readline()
    done.set()
threading.Thread(target=stop,daemon=True).start()
base=peak=memory()
print(base,flush=True)
while not done.wait(0.01): peak=max(peak,memory())
print(max(peak,memory()),flush=True)
`
async function monitor(session) {
  const ids = (await session.send('SystemInfo.getProcessInfo')).processInfo
    .filter((p) => p.type === 'renderer')
    .map((p) => String(p.id))
  assert.ok(ids.length)
  const child = spawn('python', ['-u', '-c', watcher, ...ids], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const end = once(child, 'close')
  let output = ''
  child.stdout.on('data', (b) => {
    output += b
  })
  await Promise.race([
    once(child.stdout, 'data'),
    end.then(() => {
      if (!output) throw Error('Python psutil required')
    }),
  ])
  return async () => {
    child.stdin.end('stop\n')
    const [code] = await end
    assert.equal(code, 0)
    const [start, peak] = output.trim().split(/\s+/).map(Number)
    assert.ok(peak >= start)
    return { privateMiB: peak / 1048576, growthMiB: (peak - start) / 1048576 }
  }
}
function instrument() {
  const stats = { pngCount: 0, pngWait: 0, readWait: 0, longTasks: 0, longest: 0 }
  const observer = new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      stats.longTasks++
      stats.longest = Math.max(stats.longest, e.duration)
    }
  })
  observer.observe({ type: 'longtask' })
  const encode = HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
    stats.pngCount++
    const t = performance.now()
    return encode.call(
      this,
      (b) => {
        stats.pngWait += performance.now() - t
        callback(b)
      },
      ...args,
    )
  }
  const read = Blob.prototype.arrayBuffer
  Blob.prototype.arrayBuffer = async function () {
    const t = performance.now()
    const result = await read.call(this)
    stats.readWait += performance.now() - t
    return result
  }
  globalThis.exportStats = stats
}

async function sample(url, kind, side, frames, profile) {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const page = await browser.newPage({
      offline: true,
      reducedMotion: 'reduce',
      viewport: { width: 1440, height: 900 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url.href + (profile ? '#profile-export' : ''))
    await page.waitForSelector('#recovery[data-state=ready]')
    if (kind === 'linked' || kind === 'background') {
      await page.click('#start')
      const project = JSON.parse(await readFile('dist/linked.astralgraphics', 'utf8'))
      if (kind === 'background') {
        const plate = project.plates.find((p) => p.id === project.active)
        project.version = 2
        delete plate.links
        plate.layers.reverse()
      }
      page.once('dialog', (d) => d.accept())
      await page.setInputFiles('#json', {
        name: 'benchmark.astralgraphics',
        mimeType: 'application/json',
        buffer: globalThis.Buffer.from(JSON.stringify(project)),
      })
      await page.waitForSelector('#board [data-generator=contours]')
    } else {
      await page.click('[data-plate=concentric-circles]')
      await page.click('#start')
      await page.click('[data-keyframe=radius]')
      await setNumber(page, '#frames', frames)
      await setNumber(page, '#frame', frames - 1)
      await setNumber(page, 'input[type=number][data-key=radius]', 300)
    }
    await page.click('#output')
    await page.selectOption('#format', 'APNG')
    await setNumber(page, '#width', side)
    await setNumber(page, '#height', side)
    await page.locator('#preview').evaluate((el) => el.decode())
    const stop = profile ? await monitor(await browser.newBrowserCDPSession()) : null
    let memory, file, ms
    try {
      if (profile) await page.evaluate(instrument)
      const pending = page.waitForEvent('download', { timeout: 90000 })
      const t = performance.now()
      await page.evaluate(() => document.querySelector('#download').click())
      file = await (await pending).path()
      ms = performance.now() - t
    } finally {
      if (stop) memory = await stop()
    }
    const bytes = await readFile(file)
    assert.equal(bytes.readUInt32BE(16), side)
    const header = bytes.indexOf('acTL')
    assert.ok(header > 0)
    assert.equal(bytes.readUInt32BE(header + 4), frames)
    assert.deepEqual(errors, [])
    return {
      ms,
      bytes: bytes.length,
      sha256: sha256(bytes),
      ...memory,
      ...(profile
        ? await page.evaluate(() => ({
            ...globalThis.exportStats,
            phases: performance.getEntriesByName('astral-export').at(-1)?.detail,
          }))
        : {}),
    }
  } finally {
    await browser.close()
  }
}
await runQa('animation-benchmark', { cases: [] }, async (report, save) => {
  report.baseline = sha256(await readFile(baseline))
  assert.equal(report.baseline, 'fbd95190fb7c08bd3292ee353069cfdaa82d00cf9a789d6d4e96bbb0a5ee2828')
  for (const [kind, side, frames, count] of inputs) {
    const row = { kind, side, frames, base: [], candidate: [] }
    report.cases.push(row)
    // Instrument the diagnostic pair separately from the alternating timed pairs.
    for (let i = 0; i <= count; i++) {
      const order = i % 2 ? ['candidate', 'base'] : ['base', 'candidate']
      for (const key of order) {
        const result = await sample(key === 'base' ? baseline : html, kind, side, frames, i === 0)
        if (!i && key === 'candidate') assert.ok(result.phases)
        row[key].push(result)
        await save()
        assert.equal(result.sha256, row.base[0].sha256, kind + ' output changed')
      }
    }
    for (const key of ['base', 'candidate']) {
      const sorted = row[key]
        .slice(1)
        .map((x) => x.ms)
        .sort((a, b) => a - b)
      row[key + 'Median'] = sorted[Math.floor(count / 2)]
      row[key + 'P95'] = sorted[Math.ceil(count * 0.95) - 1]
    }
    log(kind, row.baseMedian, row.candidateMedian)
  }
  assert.equal(sha256(await readFile(html)), report.sha256)
})
