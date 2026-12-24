/* global URL */
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

export const html = new URL('../dist/web-01.html', import.meta.url)
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// Replace an earlier PASS before launching a browser. An interrupted run stays RUNNING.
export async function runQa(name, fields, check) {
  const output = new URL('../dist/' + name + '.json', import.meta.url)
  const report = { ...fields, status: 'RUNNING', startedAt: new Date().toISOString() }
  const save = () => writeFile(output, JSON.stringify(report, null, 2) + '\n')
  await save()
  try {
    report.sha256 = sha256(await readFile(html))
    await check(report, save)
    report.status = 'PASS'
  } catch (error) {
    report.status = 'ISSUES'
    report.error = error.message
    throw error
  } finally {
    await save()
  }
}
