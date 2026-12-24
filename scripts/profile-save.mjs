import { Buffer } from 'node:buffer'
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { launchDesktop } from './desktop-session.mjs'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import process from 'node:process'
import { sha256 } from './qa-report.mjs'
import { log } from 'node:console'
import { once } from 'node:events'

const limit = process.argv[4] === '--limit'
const idle = process.argv[4] === '--idle'
assert.equal(process.argv.length, limit || idle ? 5 : 4, 'Pass 1.1.1 and 1.1.5 executables')
const paths = { base: resolve(process.argv[2]), candidate: resolve(process.argv[3]) }
const size = (limit ? 192 : 32) * 1048576
const expected = Buffer.alloc(size)
for (let i = 0; i < size; i++) expected[i] = 1 + (i % 251)
const digest = sha256(expected)
await mkdir('dist', { recursive: true })
const report = {
  startedAt: new Date().toISOString(),
  status: 'RUNNING',
  size,
  digest,
  executables: {},
  samples: [],
  medianMs: {},
}
const save = () =>
  writeFile(
    idle ? 'dist/save115-idle.json' : limit ? 'dist/save115-limit.json' : 'dist/save115.json',
    JSON.stringify(report, null, 2) + '\n',
  )

async function run(version, mode) {
  const exe = paths[version]
  const dir = await mkdtemp(resolve('dist/desktop-test-'))
  const target = await mkdtemp(join(dir, 'desktop-test-'))
  const file = join(target, '传输.zip')
  const interrupt = mode === 'failure' || mode === 'cancel'
  const original = Buffer.from('AstralGraphics save113 original')
  if (interrupt) await writeFile(file, original, { flag: 'wx' })
  const { app, page, close } = await launchDesktop(exe, dir)
  try {
    await page.waitForSelector('#recovery[data-state=ready]')
    await page.evaluate(() => {
      globalThis.location.hash = 'profile-save'
    })
    await page.reload()
    await page.waitForSelector('#recovery[data-state=ready]')
    if (version === 'candidate') {
      await page.waitForFunction(() => typeof globalThis.profileSave === 'function')
    }
    await page.evaluate((size) => {
      const bytes = new Uint8Array(size)
      for (let i = 0; i < size; i++) bytes[i] = 1 + (i % 251)
      globalThis.payload = new globalThis.Blob([bytes], { type: 'application/zip' })
      globalThis.sharedEvents = 0
      globalThis.chrome.webview.addEventListener(
        'sharedbufferreceived',
        () => globalThis.sharedEvents++,
      )
    }, size)
    const attempt = async (mode) => {
      const helper = spawn(
        'python.exe',
        ['-u', resolve('scripts/profile-save.py'), String(app.pid), exe, file, mode],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] },
      )
      try {
        let text = ''
        helper.stdout.on('data', (b) => {
          text += b
        })
        const closed = once(helper, 'close')
        await Promise.race([
          once(helper.stdout, 'data'),
          closed.then(() => {
            if (!text) throw Error('Dialog monitor failed')
          }),
        ])
        const start = Date.now()
        const call = page.evaluate(
          async ({ version, mode }) => {
            const name = 'AstralGraphics-01.zip'
            const blob = globalThis.payload
            globalThis.sharedEvents = 0
            if (mode === 'idle') {
              const invoke = globalThis.__TAURI__.core.invoke
              const args = { name, size: blob.size, allowShared: false }
              const { id } = await invoke('begin_save', args)
              const bytes = new Uint8Array(await blob.slice(0, 1048576).arrayBuffer())
              await invoke('write_chunk', bytes, {
                headers: { 'x-astral-id': id, 'x-astral-offset': '0' },
              })
              const busy = await invoke('begin_save', args).catch(String)
              if (busy !== '已有文件正在保存') throw Error('Expected an exclusive session')
              await new Promise((resolve) => globalThis.setTimeout(resolve, 125000))
              const result = await invoke('finish_save', { id }).catch(String)
              if (result !== '保存会话已结束') throw Error('Session did not expire: ' + result)
              return { result: 'expired', slices: 1, sharedEvents: globalThis.sharedEvents }
            }
            if (mode === 'limit') {
              const rejected = await globalThis.__TAURI__.core
                .invoke('begin_save', {
                  name,
                  size: blob.size + 1,
                  allowShared: true,
                })
                .catch(String)
              if (!String(rejected).includes('192 MiB')) throw Error('Missing native size guard')
            }
            let slices = 0
            const fail = () => {
              throw Error('injected read failure')
            }
            if (version === 'candidate') {
              const slice = blob.slice.bind(blob)
              blob.slice = (...args) => {
                if (++slices === 3 && mode === 'failure') fail()
                return slice(...args)
              }
            } else if (mode === 'failure') {
              // 1.1.1 reads the whole blob before invoking the native picker.
              blob.arrayBuffer = async () => fail()
            }
            let result
            try {
              if (version === 'base') {
                const ok = await globalThis.__TAURI__.core.invoke(
                  'save_document',
                  new Uint8Array(await blob.arrayBuffer()),
                  { headers: { 'x-astral-name': name } },
                )
                result = ok ? 'saved' : 'cancelled'
              } else {
                result = await globalThis.profileSave(name, blob)
              }
            } catch (e) {
              if (mode !== 'failure' || e.message !== 'injected read failure') throw e
              result = 'failed'
            } finally {
              delete blob.slice
              delete blob.arrayBuffer
            }
            return { result, slices, sharedEvents: globalThis.sharedEvents }
          },
          { version, mode },
        )
        const info = await Promise.race([
          call,
          closed.then(() => {
            throw Error('Dialog monitor exited before save finished')
          }),
        ])
        const end = Date.now()
        helper.stdin.end('stop\n')
        assert.equal((await closed)[0], 0)
        const { visible, submitted, ...memory } = JSON.parse(text.trim().split('\n').at(-1))
        if (version === 'base' && mode === 'failure') {
          assert.equal(visible, undefined)
        } else {
          assert.ok(visible >= start && submitted >= visible)
        }
        if (mode === 'idle') {
          assert.equal(info.result, 'expired')
          assert.deepEqual(await readdir(target), [])
        } else if (mode === 'failure' || mode === 'cancel') {
          assert.equal(info.result, mode === 'cancel' ? 'cancelled' : 'failed')
          assert.equal(info.slices, version === 'candidate' && mode === 'failure' ? 3 : 0)
          assert.deepEqual(await readdir(target), ['传输.zip'])
          assert.deepEqual(await readFile(file), original)
          info.originalPreserved = true
        } else {
          assert.equal(info.result, 'saved')
          if (version === 'candidate') {
            assert.equal(info.slices, size / 1048576)
            assert.equal(info.sharedEvents, 1)
          }
          assert.deepEqual(await readdir(target), ['传输.zip'])
          assert.equal(sha256(await readFile(file)), digest)
        }
        return {
          version,
          mode,
          pid: app.pid,
          totalMs: end - start,
          untilVisibleMs: visible === undefined ? null : visible - start,
          pickerMs: visible === undefined ? null : submitted - visible,
          afterSubmitMs: visible === undefined ? null : end - submitted,
          ...info,
          ...memory,
        }
      } finally {
        if (helper.exitCode === null) helper.kill()
      }
    }
    const row = await attempt(mode)
    if (interrupt) row.retry = await attempt('retry')
    log(row)
    report.samples.push(row)
    await save()
  } finally {
    await close()
  }
}

await save()
try {
  for (const key of Object.keys(paths)) report.executables[key] = sha256(await readFile(paths[key]))
  assert.equal(
    report.executables.base,
    '5722bce87ae956e0b71759487253450bb76cb591209bef073152e9f1bb464bd7',
  )
  assert.notEqual(report.executables.candidate, report.executables.base)
  if (idle) {
    await run('candidate', 'idle')
  } else if (limit) {
    await run('candidate', 'limit')
  } else {
    for (const [i, mode] of ['warmup', 'timed', 'timed', 'timed', 'memory'].entries()) {
      for (const key of i % 2 ? ['candidate', 'base'] : ['base', 'candidate']) await run(key, mode)
    }
    for (const version of Object.keys(paths)) {
      const times = report.samples
        .filter((s) => s.version === version && s.mode === 'timed')
        .map((s) => s.totalMs)
        .sort((a, b) => a - b)
      report.medianMs[version] = times[1]
    }
    for (const mode of ['cancel', 'failure']) {
      for (const key of Object.keys(paths)) await run(key, mode)
    }
    log('Median ms', report.medianMs)
    assert.ok(report.medianMs.candidate < report.medianMs.base)
    const [base, candidate] = report.samples.filter((s) => s.mode === 'memory')
    assert.ok(candidate.growthMiB < base.growthMiB)
  }
  report.status = 'PASS'
} catch (e) {
  report.status = 'ISSUES'
  report.error = e.message
  throw e
} finally {
  await save()
}
