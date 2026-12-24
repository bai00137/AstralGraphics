import { createRequire } from 'node:module'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import process from 'node:process'
import { createServer } from 'node:net'
import { once } from 'node:events'

const { chromium } = createRequire(import.meta.url)('playwright')

// A restart reuses dir for recovery. Benchmarks use a fresh dir for each sample.
export async function launchDesktop(exe, dir, onPage = () => {}) {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  await once(server, 'close')
  const app = spawn(exe, [], {
    cwd: dir,
    windowsHide: true,
    stdio: 'inherit',
    env: {
      ...process.env,
      TEMP: dir,
      TMP: dir,
      WEBVIEW2_USER_DATA_FOLDER: join(dir, 'profile'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        '--remote-debugging-address=127.0.0.1 --remote-debugging-port=' +
        port +
        ' --disable-background-networking --host-resolver-rules="MAP * ~NOTFOUND"',
    },
  })
  const exited = once(app, 'exit')
  let browser
  async function close() {
    if (browser) await browser.close().catch(() => {})
    if (app.exitCode === null) app.kill()
    await exited
  }
  try {
    let last
    for (let i = 0; i < 80 && !browser; i++) {
      if (app.exitCode !== null) throw Error('Application exited: ' + app.exitCode)
      try {
        browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 1500 })
      } catch (e) {
        last = e
        await delay(250)
      }
    }
    if (!browser) throw last
    const context = browser.contexts()[0]
    const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 10000 }))
    onPage(page)
    page.setDefaultTimeout(12000)
    await page.waitForURL(/^https?:\/\/tauri\.localhost\//)
    await context.setOffline(true)
    return { app, page, close }
  } catch (error) {
    await close()
    throw error
  }
}
