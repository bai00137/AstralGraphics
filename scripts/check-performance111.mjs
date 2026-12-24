import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { table } from 'node:console'
import { runQa } from './qa-report.mjs'

// Evaluate a completed run separately. A successful benchmark only establishes
// correctness and sample collection. Never mix builds or select faster runs.
await runQa('performance111', { goals: [] }, async (report) => {
  async function load(name, hash = report.sha256) {
    const data = JSON.parse(await readFile('dist/' + name + '.json', 'utf8'))
    assert.equal(data.status, 'PASS', name)
    assert.equal(data.sha256, hash, name)
    return data
  }
  const current = await load('benchmark')
  const old = await load(
    'benchmark-1.1',
    'edeed9a2e7cf7d2dcb9c8ad8aeb4eace977964303c27978c2f0a0062983c9b01',
  )
  const paired = await load('animation-benchmark')
  assert.equal(paired.baseline, 'fbd95190fb7c08bd3292ee353069cfdaa82d00cf9a789d6d4e96bbb0a5ee2828')
  assert.deepEqual(current.environment, old.environment)
  function check(name, actual, limit) {
    assert.ok(Number.isFinite(actual) && actual > 0, name)
    report.goals.push({ name, actual, limit, pass: actual <= limit })
  }
  for (const [id, limit, n] of [
    ['startup', 210, 7],
    ['concentric-circles', 2, 21],
    ['halftone', 10, 21],
    ['PNG', 115, 7],
    ['APNG', 210, 7],
  ]) {
    const row = current.metrics.find((r) => r.id === id)
    assert.equal(row.samplesMs.length, n)
    check(id, row.medianMs, limit)
    if (id === 'APNG') check('APNG P95', row.p95Ms, 240)
  }
  for (const data of [current, old]) assert.equal(data.pngDialogMs.length, 7)
  const median = (data) => data.pngDialogMs.toSorted((a, b) => a - b)[3]
  check('PNG dialog', median(current), median(old))
  for (const kind of ['background', 'linked']) {
    const row = paired.cases.find((c) => c.kind === kind)
    assert.equal(row.frames, 48)
    assert.equal(row.side, kind === 'linked' ? 480 : 1080)
    for (const group of [row.base, row.candidate]) {
      assert.equal(group.length, 4)
      for (const sample of group) assert.equal(sample.sha256, row.base[0].sha256)
    }
    check(kind + ' ms', row.candidateMedian, row.baseMedian * 0.7)
    check(kind + ' MiB', row.candidate[0].privateMiB, row.base[0].privateMiB * 0.75)
  }
  table(report.goals)
  assert.ok(
    report.goals.every((g) => g.pass),
    'Performance targets missed',
  )
})
