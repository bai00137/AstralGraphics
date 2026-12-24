import { spawnSync } from 'node:child_process'
import { log } from 'node:console'
import process from 'node:process'
import { runQa } from './qa-report.mjs'

const checks = [
  'web',
  'project',
  'timeline',
  'nodes',
  'streams',
  'render',
  'export',
  'motion',
  'sound',
  'presets',
  'batch',
  'png-preview',
  'dense',
  'preset-library',
  'timeline11',
]
await runQa('regression', { results: {} }, async ({ results }, save) => {
  for (const name of checks) {
    log('Running', name)
    const run = spawnSync(process.execPath, ['scripts/check-' + name + '.mjs'], {
      stdio: 'inherit',
    })
    if (run.error) throw run.error
    results[name] = run.status === 0 ? 'PASS' : 'FAIL'
    await save()
    log(name, results[name])
  }
  log(results)
  if (Object.values(results).includes('FAIL')) throw Error('Regression failed')
})
