/* global document */
import { launchDesktop } from './desktop-session.mjs'
import { Buffer } from 'node:buffer'
import { mkdtemp, readFile, mkdir, writeFile, readdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import process from 'node:process'
import { sha256 } from './qa-report.mjs'
import { log } from 'node:console'
import { unzip, compareAnimation } from './animation-assertions.mjs'

import {
  setNumber,
  startCircles,
  animateRadius,
  linkCount,
  assertLinkedProject,
} from './project-sample.mjs'
const exe = resolve(process.argv[2] ?? 'apps/desktop/src-tauri/target/release/AstralGraphics.exe')
await mkdir('dist', { recursive: true })
const dir = await mkdtemp(resolve('dist/desktop-test-'))
const project = join(dir, '节点 试作.astralgraphics')
const fixedProject = join(dir, '固定步长 版本四.astralgraphics')
const count = 'input[type=number][data-key=count]'
const step = 'input[type=number][data-key=step]'

async function checkSpacing(page, fps) {
  if ((await page.getAttribute('#expand-time', 'aria-expanded')) === 'false')
    await page.click('#expand-time')
  assert.equal(await page.inputValue('#fps'), String(fps))
  assert.equal(await page.inputValue('#frames'), '3')
  for (const [frame, expected] of [48, 36, 24].entries()) {
    await setNumber(page, '#frame', frame)
    assert.equal(Number(await page.inputValue(count)), expected)
    assert.equal(Number(await page.inputValue(step)), 7.5)
  }
}

function ringPlate(data) {
  assert.equal(data.version, 4)
  assert.equal(data.active, 'radial-array')
  const plate = data.plates.find((p) => p.id === data.active)
  assert.equal(plate.layers[0].fixedStep, true)
  assert.deepEqual(
    plate.layers[0].keys.map((k) => [k.key, k.frame, k.value]),
    [
      ['count', 0, 48],
      ['count', 2, 24],
    ],
  )
  return plate
}

async function checkSmallSave(page, dialog) {
  const folder = await mkdtemp(join(dir, 'desktop-test-'))
  const path = join(folder, '整包.zip')
  const size = 1024 * 1024
  // Exercise the native command at the largest whole-file size, including
  // a real picker cancellation before retrying in the same workbench.
  const save = () =>
    page.evaluate((length) => {
      const data = new Uint8Array(length).fill(93)
      return globalThis.__TAURI__.core.invoke('save_document', data, {
        headers: { 'x-astral-name': 'AstralGraphics-01.zip' },
      })
    }, size)
  const [cancelled] = await Promise.all([save(), dialog()])
  assert.equal(cancelled, false)
  assert.deepEqual(await readdir(folder), [])
  const [saved] = await Promise.all([save(), dialog(path)])
  assert.equal(saved, true)
  assert.deepEqual(await readdir(folder), ['整包.zip'])
  assert.deepEqual(await readFile(path), Buffer.alloc(size, 93))
  log('Native 1 MiB picker cancellation and retry passed')
}

async function run(stage) {
  const errors = []
  const { app, page, close } = await launchDesktop(exe, dir, (view) => {
    view.on('pageerror', (e) => errors.push(e.message))
    view.on('console', (m) => {
      if (m.type() === 'error') {
        errors.push(m.text())
        log(m.text())
      }
    })
  })
  const dialog = async (path) => {
    const args = [resolve('scripts/desktop-dialog.py'), String(app.pid), exe]
    if (path) args.push(path)
    await promisify(execFile)('python.exe', args, { windowsHide: true, timeout: 20000 })
  }
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForSelector(
      stage === 'initial' ? '#recovery[data-state=ready]' : '#recovery[data-state=restored]',
    )
    assert.equal(await page.evaluate(() => typeof globalThis.__TAURI__?.core?.invoke), 'function')
    log('WebView2', page.url(), await page.evaluate(() => globalThis.navigator.userAgent))
    if (stage === 'initial' && process.argv.includes('--profile-ipc')) {
      // A missing name makes the native command return after IPC deserialization,
      // without opening a dialog, choosing a path or writing any data.
      const samples = await page.evaluate(async () => {
        const rows = []
        for (const mib of [0, 4, 32]) {
          const blob = new globalThis.Blob([new Uint8Array(mib * 1048576)])
          const times = []
          for (let i = 0; i < 6; i++) {
            const start = globalThis.performance.now()
            const bytes = new Uint8Array(await blob.arrayBuffer())
            const sent = globalThis.performance.now()
            const result = await globalThis.__TAURI__.core
              .invoke('save_document', bytes)
              .catch(String)
            if (result !== '缺少建议文件名') throw Error('Unexpected IPC reply ' + result)
            const end = globalThis.performance.now()
            if (i) times.push({ copy: sent - start, ipc: end - sent })
          }
          rows.push({ mib, times })
        }
        return rows
      })
      await writeFile(join(dir, 'ipc.json'), JSON.stringify(samples))
      log('IPC samples', JSON.stringify(samples))
    }
    const click = (s) => page.click(s)
    const status = (message) =>
      page.waitForFunction(
        (text) => document.querySelector('#status')?.textContent.includes(text),
        message,
      )
    const savedProject = async () => {
      // Repeated saves share a status message. Wait for the native write to finish first.
      await page.waitForSelector('#save:enabled')
      await status('工程已保存')
    }
    const choose = async (button, path) => {
      await click(button)

      await dialog(path).catch(async (error) => {
        log('Status', await page.locator('#status').textContent(), errors)
        throw error
      })
    }
    if (stage === 'restore-fixed') {
      await click('#start')
      await checkSpacing(page, 30)
      const recovered = join(dir, '自动恢复 后.astralgraphics')
      await page.keyboard.press('Control+s')
      await dialog(recovered)
      await savedProject()
      const expected = JSON.parse(await readFile(fixedProject))
      const plate = ringPlate(expected)
      assert.equal(plate.timeline.fps, 24)
      plate.timeline.fps = 30
      assert.deepEqual(JSON.parse(await readFile(recovered)), expected)
      await click('#tabs button:nth-child(2)')
      await click('[data-op=copy]')
      if ((await page.getAttribute('#expand-time', 'aria-expanded')) === 'false')
        await page.click('#expand-time')
      await setNumber(page, '#frames', 24)
      await page.evaluate(() => {
        const original = globalThis.Worker
        globalThis.workerPngs = 0
        globalThis.Worker = class extends original {
          constructor(...args) {
            super(...args)
            this.addEventListener('message', (e) => {
              if (e.data?.type === 'image/png') globalThis.workerPngs++
            })
          }
        }
      })
      const multi = join(dir, '多层.apng')
      await click('#output')
      await page.selectOption('#format', 'APNG')
      await setNumber(page, '#width', 320)
      await setNumber(page, '#height', 320)
      await choose('#download', multi)
      await page.waitForSelector('#export[open]', { state: 'detached' })
      const data = await readFile(multi)
      const header = data.indexOf('acTL')
      assert.ok(header > 0)
      assert.equal(data.readUInt32BE(header + 4), 24)
      const encoded = await page.evaluate(() => globalThis.workerPngs)
      assert.ok(encoded > 0)
      log('Native multi-layer APNG worker encodes', encoded)
      // Hold just the second Blob read so a real progress update can be inspected
      // before cancelling. Never inject a synthetic success or bypass the picker.
      const folder = await mkdtemp(join(dir, 'desktop-test-'))
      const pauseSecondRead = (type) =>
        page.evaluate((type) => {
          globalThis.resumeRead = undefined
          const slice = globalThis.Blob.prototype.slice
          globalThis.Blob.prototype.slice = function (...args) {
            const part = slice.apply(this, args)
            if (args[0] === 1048576 && this.type === type) {
              const read = part.arrayBuffer.bind(part)
              part.arrayBuffer = async () => {
                globalThis.Blob.prototype.slice = slice
                await new Promise((resolve) => {
                  globalThis.resumeRead = resolve
                })
                return read()
              }
            }
            return part
          }
        }, type)
      await pauseSecondRead('application/zip')
      await click('#output')
      await page.selectOption('#format', 'ZIP')
      await setNumber(page, '#width', 960)
      await setNumber(page, '#height', 960)
      await choose('#download', join(folder, '中断.zip'))
      await page.waitForFunction(() => !!globalThis.resumeRead)
      assert.match(await page.innerText('#download'), /正在保存 [0-9]+%/)
      await page.screenshot({ path: join(dir, 'saving112.png') })
      log('Save UI', await page.evaluate(() => [globalThis.innerWidth, globalThis.innerHeight]))
      await click('#closeExport')
      await page.evaluate(() => globalThis.resumeRead())
      await status('已取消导出')
      assert.deepEqual(await readdir(folder), [])
      await click('#closeExport')

      // Extend the verified v4 fixture with valid, inactive animation tracks.
      // The parser and serializer must preserve these bytes without padding.
      const large = JSON.parse(await readFile(fixedProject))
      const ring = ringPlate(large).layers[0]
      const keys = Array.from({ length: 96 }, (_, frame) => ({
        frame,
        key: 'count',
        value: 24 + (frame % 25),
        easing: 'linear',
      }))
      for (const plate of large.plates.slice(2)) {
        plate.timeline = { fps: 24, frames: 96 }
        for (let i = 0; i < 12; i++) plate.layers.push({ ...ring, visible: false, keys })
      }
      const source = join(dir, '大工程.astralgraphics')
      const destination = join(folder, '另存.astralgraphics')
      await writeFile(source, JSON.stringify(large) + '\n')
      const original = await readFile(source)
      assert.ok(original.length > 1048576 && original.length <= 4194304)
      page.once('dialog', (d) => d.accept())
      await choose('#load', source)
      await status('已打开工程')
      await pauseSecondRead('application/json;charset=utf-8')
      await choose('#save', destination)
      await page.waitForFunction(() => !!globalThis.resumeRead)
      const modal = 'dialog[open][aria-label="保存工程"]'
      const progress = await page.innerText(modal + ' [role=status]')
      assert.equal(progress, '正在保存 ' + Math.floor((1048576 / original.length) * 100) + '%')
      await page.screenshot({ path: join(dir, 'project-save113.png') })
      log(
        'Project save UI',
        original.length,
        progress,
        await page.evaluate(() => [globalThis.innerWidth, globalThis.innerHeight]),
      )
      await click(modal + ' button:enabled')
      await page.evaluate(() => globalThis.resumeRead())
      await status('已取消保存')
      await page.waitForSelector(modal, { state: 'detached' })
      assert.deepEqual(await readdir(folder), [])
      assert.deepEqual(await readFile(source), original)
      await choose('#save', destination)
      await savedProject()
      await page.waitForSelector(modal, { state: 'detached' })
      assert.deepEqual(await readdir(folder), ['另存.astralgraphics'])
      assert.deepEqual(await readFile(destination), original)
      log('Project cancel and retry byte match', sha256(original))

      // Explicitly negotiate binary fallback, then reload during another save.
      const fallbackFolder = await mkdtemp(join(dir, 'desktop-test-'))
      for (const complete of [true, false]) {
        const path = join(fallbackFolder, complete ? '回退.zip' : '重载.zip')
        const operation = page.evaluate(async (complete) => {
          const invoke = globalThis.__TAURI__.core.invoke
          const session = await invoke('begin_save', {
            name: 'AstralGraphics-01.zip',
            size: 1048579,
            allowShared: false,
          })
          if (!session || session.shared) throw Error('Expected binary transfer')
          const { id } = session
          const append = (offset, bytes) =>
            invoke('write_chunk', bytes, {
              headers: { 'x-astral-id': id, 'x-astral-offset': String(offset) },
            })
          await append(0, new Uint8Array(1048576).fill(93))
          if (complete) {
            await append(1048576, new Uint8Array([2, 5, 7]))
            await invoke('finish_save', { id })
          }
          return id
        }, complete)
        await dialog(path)
        const id = await operation
        if (complete) {
          const bytes = await readFile(path)
          assert.equal(bytes.length, 1048579)
          assert.ok(bytes.subarray(0, 1048576).every((x) => x === 93))
          assert.deepEqual([...bytes.subarray(-3)], [2, 5, 7])
        } else {
          assert.equal((await readdir(fallbackFolder)).length, 2)
          await page.reload()
          await page.waitForSelector('#recovery[data-state=restored]')
          const result = await page.evaluate(
            (id) => globalThis.__TAURI__.core.invoke('finish_save', { id }).catch(String),
            id,
          )
          assert.equal(result, '保存会话已结束')
          assert.deepEqual(await readdir(fallbackFolder), ['回退.zip'])
        }
      }
      log('Native progress, cancellation, binary fallback, reload and stale session passed')
      assert.deepEqual(errors, [])
      log(
        'v4 process restart: recovered autosave-only 30 fps, original still 24 fps, fixed step 7.5',
      )
      return
    }
    if (stage === 'restore-nodes') {
      await click('#start')
      await click('#nodes')
      await page.waitForSelector('[data-link="0"]')
      await page.screenshot({ path: join(dir, 'desktop.png') })
      await click('#close-nodes')
      await page.keyboard.press('Control+s')
      const copy = join(dir, '重启后.astralgraphics')
      await dialog(copy)
      await savedProject()
      assert.deepEqual(await readFile(copy), await readFile(project))
      assert.deepEqual(errors, [])
      log('Restart, recovery and Ctrl+S passed')

      await click('#back')
      await click('[data-plate=radial-array]')
      await click('#start')
      await click('[data-keyframe=count]')
      await setNumber(page, '#frames', 3)
      await setNumber(page, '#frame', 2)
      await setNumber(page, count, 24)
      await setNumber(page, step, 7.5)
      await click('[data-keyframe=step]')
      await checkSpacing(page, 24)
      await choose('#save', fixedProject)
      await savedProject()
      const saved = await readFile(fixedProject)
      // Pin the 0.10.0 version 4 fixture before checking this build's round trip.
      assert.equal(
        sha256(saved),
        '091e99d9c55d5982c62a27598fcf66e37a6b422d6c01f14ec60e5462e19c0fc3',
      )
      const data = JSON.parse(saved)
      assert.deepEqual(ringPlate(data).timeline, { frames: 3, fps: 24 })
      assert.equal(data.plates.find((p) => p.id === 'concentric-circles').links.length, 1)

      await click('#reset')
      assert.equal(await page.inputValue(count), '48')
      await page.waitForSelector('#recovery[data-state=saved]')
      page.once('dialog', (d) => d.accept())
      await choose('#load', fixedProject)
      await status('已打开工程')
      await checkSpacing(page, 24)
      const roundTrip = join(dir, '重新打开 版本四.astralgraphics')
      await choose('#save', roundTrip)
      await savedProject()
      assert.deepEqual(await readFile(roundTrip), saved)
      log('v4 save/open byte match, counts 48/36/24 at fixed 7.5 degrees')
      // Only IndexedDB can supply this edit on the next process launch.
      await setNumber(page, '#fps', 30)
      await page.waitForSelector('#recovery[data-state=saved]')
      assert.deepEqual(errors, [])
      return
    }
    await startCircles(page)
    await animateRadius(page)
    await linkCount(page)
    await choose('#save')
    await status('已取消保存')
    await choose('#save', project)
    await savedProject()
    const bytes = await readFile(project)
    assert.equal(JSON.parse(bytes).version, 3)
    assertLinkedProject(bytes)
    await click('#reset')
    const broken = join(dir, 'invalid.json')
    await writeFile(broken, '{broken')
    await choose('#load', broken)
    await status('JSON')
    page.once('dialog', (d) => d.accept())
    await choose('#load', project)
    await status('已打开工程')
    await page.waitForSelector('#recovery[data-state=saved]')
    await choose('#save', join(dir, '复制.astralgraphics'))
    await savedProject()
    assert.deepEqual(await readFile(join(dir, '复制.astralgraphics')), bytes)
    for (const type of ['JSON', 'PARAMS', 'SVG', 'PNG', 'ZIP', 'APNG']) {
      await click('#output')
      await page.selectOption('#format', type)
      if (!['JSON', 'PARAMS'].includes(type)) {
        await setNumber(page, '#width', 320)
        await setNumber(page, '#height', 320)
      }
      const path = join(
        dir,
        '导出 ' + type + '.' + (type === 'PARAMS' ? 'json' : type.toLowerCase()),
      )
      await choose('#download', path)
      await page.waitForSelector('#export[open]', { state: 'detached' })
      const data = await readFile(path)
      if (type === 'JSON') assert.equal(JSON.parse(data).links.length, 1)
      else if (type === 'PARAMS') assert.equal(JSON.parse(data).parameters.count, 24)
      else if (type === 'SVG') assert.match(data.toString(), /<svg /)
      else if (type === 'ZIP') assert.equal(data.readUInt32LE(0), 0x04034b50)
      else {
        assert.equal(data.readUInt32BE(0), 0x89504e47)
        assert.equal(data.includes('acTL'), type === 'APNG')
      }
      log(type, data.length)
    }
    const sequence = unzip(await readFile(join(dir, '导出 ZIP.zip')))
    assert.equal(sequence.length, 4)
    assert.deepEqual(sequence[0], await readFile(join(dir, '导出 PNG.png')))
    await compareAnimation(page, sequence, await readFile(join(dir, '导出 APNG.apng')), 24)
    await click('#output')
    await page.selectOption('#format', 'BATCH')
    await page.fill('#batch-name', '星环')
    await setNumber(page, '#width', 320)
    await setNumber(page, '#height', 320)
    const pack = join(dir, '多规格.zip')
    await choose('#download', pack)
    await page.waitForSelector('#export[open]', { state: 'detached' })
    const items = unzip(await readFile(pack), ['星环@1x.png', '星环@2x.png', '星环.svg'])
    assert.deepEqual(items[0], sequence[0])
    assert.equal(items[1].readUInt32BE(16), 640)
    assert.deepEqual(items[2], await readFile(join(dir, '导出 SVG.svg')))
    await click('#preset')
    await click('[data-rename="0"]')
    await page.fill('#preset-name', '同心圆')
    await page.press('#preset-name', 'Enter')
    const preset = join(dir, '同心圆.agpreset')
    await choose('[data-export-preset="0"]', preset)
    await status('预设已保存')
    const savedPreset = JSON.parse(await readFile(preset))
    assert.equal(savedPreset.name, '同心圆')
    assert.equal(savedPreset.format, 'astralgraphics.preset')
    await choose('#import-preset', preset)
    await page.waitForSelector('[data-use="1"]')
    if (process.argv[3] && process.argv[3] !== '--profile-ipc') {
      const webFile = join(dir, 'Web.agpreset')
      await writeFile(webFile, await readFile(resolve(process.argv[3])))
      await choose('#import-preset', webFile)
      await page.waitForSelector('[data-use="2"]')
      const copy = join(dir, '来自 Web.agpreset')
      await choose('[data-export-preset="2"]', copy)
      await status('预设已保存')
      assert.deepEqual(await readFile(copy), await readFile(webFile))
      log('Web preset native roundtrip passed')
    }
    log('Batch ZIP and native preset round trip passed')
    await checkSmallSave(page, dialog)
    await page.reload()
    await page.waitForSelector('#recovery[data-state=restored]')
    await click('#start')
    await click('#nodes')
    await page.waitForSelector('[data-link="0"]')

    assert.deepEqual(errors, [])
    log('Native round trip and offline reload passed')
  } finally {
    await close()
  }
}
await run('initial')
await run('restore-nodes')
await run('restore-fixed')
log('Desktop OK', dir)
