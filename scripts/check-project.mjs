/* global URL,window,document,MutationObserver */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { log } from 'node:console'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'msedge' })
const url = new URL('../dist/web-01.html', import.meta.url).href
const errors = []
const options = { viewport: { width: 1440, height: 900 }, offline: true, reducedMotion: 'reduce' }
const count = 'input[type=number][data-key=count]'
const layers = '#tabs button:nth-child(2)'

function state(page, name) {
  return page.waitForSelector('#recovery[data-state="' + name + '"]', { state: 'attached' })
}
async function openPage(context, expected) {
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.setDefaultNavigationTimeout(30000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await state(page, expected)
  return page
}
async function edit(page, n) {
  await page.fill(count, String(n))
  await page.keyboard.press('Enter')
  assert.equal(await page.inputValue(count), String(n))
}
async function save(page, shortcut = false) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    shortcut ? page.keyboard.press('Control+s') : page.click('#save'),
  ])
  assert.ok(file.suggestedFilename().endsWith('.astralgraphics'))
  return readFile(await file.path())
}
function upload(page, buffer, name = 'test.astralgraphics') {
  return page.setInputFiles('#json', { name, mimeType: 'application/json', buffer })
}
async function replace(page, buffer, accept) {
  await Promise.all([
    page.waitForEvent('dialog').then(async (dialog) => {
      const type = dialog.type()
      if (accept) await dialog.accept()
      else await dialog.dismiss()
      assert.equal(type, 'confirm')
    }),
    upload(page, buffer),
  ])
}
function plate(project, id = project.active) {
  return project.plates.find((entry) => entry.id === id)
}
function resource(project, entry = plate(project)) {
  return project.resources[entry.layers[entry.index].resource]
}

try {
  const context = await browser.newContext(options)
  const p = await openPage(context, 'ready')
  await p.click('#start')
  await p.fill(count, '37')
  assert.equal(resource(JSON.parse(await save(p, true))).parameters.count, 37)
  await p.keyboard.press('Enter')
  await p.click('#back')
  await p.click('#next')
  await p.click('#start')
  await p.click(layers)
  await p.click('[data-op=new]')
  await p.click('[data-pick=waves]')
  await edit(p, 11)
  await p.click(layers)
  for (let i = 2; i < 16; i++) await p.click('[data-op=copy]')
  await p.click('[data-eye="0"]')
  await p.click('[data-layer="1"]')
  await p.click('[data-lock="1"]')
  await state(p, 'saved')
  const original = await save(p)
  assert.deepEqual(await save(p, true), original)
  const project = JSON.parse(original)
  assert.equal(project.format, 'astralgraphics.project')
  assert.equal(project.version, 1)
  assert.equal(project.plates.length, 22)
  assert.equal(project.active, 'concentric-circles')
  assert.equal(resource(project, plate(project, 'radial-array')).parameters.count, 37)
  const active = plate(project)
  assert.equal(active.layers.length, 16)
  assert.equal(active.layers[0].visible, false)
  assert.equal(active.index, 1)
  assert.equal(active.layers[1].locked, true)
  assert.equal(active.layers[1].resource, active.layers[15].resource)
  assert.equal(resource(project).generatorId, 'waves')
  assert.equal(resource(project).parameters.count, 11)

  await p.reload()
  await state(p, 'restored')
  assert.equal(await p.textContent('#count'), '02 / 22')
  await p.click('#start')
  assert.equal(await p.isDisabled(count), true)
  assert.equal(await p.isDisabled('#undo'), true)
  assert.deepEqual(await save(p), original)
  await p.click('#back')
  await p.click('#prev')
  await p.click('#start')
  assert.equal(await p.inputValue(count), '37')
  await edit(p, 41)
  const changed = await save(p)
  await replace(p, original, false)
  assert.deepEqual(await save(p), changed)
  const bad = JSON.parse(original)
  bad.plates.at(-1).layers[0].resource = bad.resources.length
  const lastMessage = await p.textContent('#status')
  await upload(p, Buffer.from(JSON.stringify(bad)))
  await p.waitForFunction(
    (last) => document.querySelector('#status').textContent !== last,
    lastMessage,
  )
  assert.deepEqual(await save(p), changed)
  await replace(p, original, true)
  await p.waitForSelector('#board [data-active=true][data-generator=waves]')
  assert.deepEqual(await save(p), original)
  assert.equal(await p.isDisabled('#undo'), true)
  log('Full project, keyboard download, reload, cancel and atomic import passed')

  // Migration replaces only the current plate, and can be undone.
  const legacy = resource(project, plate(project, 'radial-array'))
  await upload(p, Buffer.from(JSON.stringify(legacy)), 'legacy.json')
  await p.waitForSelector('#board [data-generator=radial-array]')
  const migrated = JSON.parse(await save(p))
  assert.equal(plate(migrated).layers.length, 1)
  assert.deepEqual(resource(migrated), legacy)
  assert.deepEqual(resource(migrated, plate(migrated, 'radial-array')), legacy)
  await p.click('#undo')
  assert.deepEqual(await save(p), original)
  await state(p, 'saved')
  const stale = await openPage(context, 'restored')
  await stale.click('#start')
  await p.click(layers)
  await p.click('[data-lock="1"]')
  await edit(p, 17)
  await state(p, 'saved')
  const newer = await save(p)
  await stale.click(layers)
  await stale.click('[data-eye="0"]')
  await state(stale, 'conflict')
  const local = JSON.parse(await save(stale))
  assert.equal(plate(local).layers[0].visible, true)
  assert.equal(resource(local).parameters.count, 11)
  await stale.close()
  await p.reload()
  await state(p, 'restored')
  await p.click('#start')
  assert.equal(await p.inputValue(count), '17')
  assert.deepEqual(await save(p), newer)
  log('Legacy migration, independent tabs and stale-write protection passed')

  // Exercise an edit made in the first DOM update, before the IDB read can resolve.
  const early = await context.newPage()
  await early.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#recovery[data-state=loading]')) return
      observer.disconnect()
      window.wasDisabled = document.querySelector('#save').disabled
      document.querySelector('#next').click()
    })
    observer.observe(document, { subtree: true, childList: true })
  })
  await early.goto(url)
  early.setDefaultTimeout(6000)
  await state(early, 'conflict')
  assert.equal(await early.evaluate(() => window.wasDisabled), true)
  assert.equal(await early.textContent('#count'), '02 / 22')
  await early.click('#start')
  assert.notDeepEqual(await save(early), newer)
  await early.close()
  await p.reload()
  await state(p, 'restored')
  await p.click('#start')
  assert.deepEqual(await save(p), newer)
  log('Early edits and startup download guard passed')

  for (const width of [320, 360, 390]) {
    await p.setViewportSize({ width, height: 844 })
    assert.equal(await p.evaluate(() => document.body.scrollWidth), width)
    assert.equal(await p.isVisible('#recovery'), true)
  }
  await p.click('#recovery')
  const [copy] = await Promise.all([p.waitForEvent('download'), p.click('#project-details .ink')])
  assert.deepEqual(await readFile(await copy.path()), newer)
  await p.click('#recovery')
  p.once('dialog', (d) => d.accept())
  await p.click('#new-project')
  await state(p, 'saved')
  await p.reload()
  await state(p, 'restored')
  assert.equal(await p.textContent('#count'), '01 / 22')
  await p.click('#start')
  const reset = JSON.parse(await save(p))
  assert.equal(resource(reset).parameters.count, 48)
  assert.ok(reset.plates.every((item) => item.layers.length === 1))
  log('Narrow layout, project dialog download and fresh project passed')
  await p.setViewportSize(options.viewport)

  // Deliberately corrupt only the snapshot in this temporary test context.
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = window.indexedDB.open('astralgraphics-recovery')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('snapshots', 'readwrite')
          tx.onabort = () => reject(tx.error)
          tx.oncomplete = () => resolve()
          const store = tx.objectStore('snapshots')
          const current = store.get('latest')
          current.onsuccess = () => store.put({ ...current.result, text: '{broken' }, 'latest')
          db.close()
        }
      }),
  )
  await p.reload()
  await state(p, 'error')
  await p.click('#start')
  await edit(p, 33)
  assert.equal(resource(JSON.parse(await save(p))).parameters.count, 33)
  await p.reload()
  await state(p, 'error')
  log('A malformed snapshot survives a failed restore and manual export')

  // Simulate losing the page without giving the app a chance to flush on exit.
  const isolated = await browser.newContext(options)
  await isolated.addInitScript(() => {
    for (const event of ['visibilitychange', 'pagehide', 'beforeunload', 'unload']) {
      window.addEventListener(event, (e) => e.stopImmediatePropagation(), true)
    }
  })
  const before = await openPage(isolated, 'ready')
  await before.click('#start')
  await edit(before, 57)
  await state(before, 'saved')
  const committed = await save(before)
  await before.close({ runBeforeUnload: false })
  const after = await openPage(isolated, 'restored')
  await after.click('#start')
  assert.deepEqual(await save(after), committed)
  await isolated.close()
  log('Recovery without unload handlers passed')

  const disabled = await browser.newContext(options)
  await disabled.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('Storage disabled')
      },
    }),
  )
  const fallback = await openPage(disabled, 'error')
  await fallback.click('#start')
  await edit(fallback, 32)
  assert.equal(resource(JSON.parse(await save(fallback))).parameters.count, 32)
  assert.deepEqual(errors, [])
  log('Manual download without IndexedDB passed')
} finally {
  await browser.close()
}
