import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { log } from 'node:console'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = join(root, 'dist')
const source = join(root, 'apps/desktop/src-tauri')
const chunks = 'transfer::tests::blocked_commit_survives_waiter_drop'
const small = 'transfer::tests::small_commit_survives_waiter_drop'
const picking = 'transfer::tests::stale_picking_id_is_rejected'
const cases = new Map([
  [chunks, 'GUARD_RELEASED_EARLY'],
  [small, 'SMALL_GUARD_RELEASED_EARLY'],
  [picking, 'STALE_PICKING_ACCEPTED'],
])
mkdirSync(dist, { recursive: true })
const temp = mkdtempSync(join(dist, 'guard-'))
const native = join(temp, 'desktop/src-tauri')
const bin = 'GuardProbe' + basename(temp).slice('guard-'.length)
const manifest = join(native, 'Cargo.toml')

function run(phase, failures = []) {
  const args = [
    'test',
    '--manifest-path',
    manifest,
    '--target-dir',
    resolve(process.env.CARGO_TARGET_DIR || join(source, 'target')),
    '--release',
    '--locked',
    '--bin',
    bin,
    '--',
    '--exact',
    ...cases.keys(),
    '--color',
    'never',
  ]
  const { status, stdout, stderr, error } = spawnSync('cargo', args, {
    cwd: root,
    // Keep libtest's per-test panic output even when the caller disables capture.
    env: { ...process.env, RUST_TEST_NOCAPTURE: '0' },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 600000,
  })
  if (error) throw error
  log(phase, 'cargo exit', status, '\n' + stdout + stderr)
  assert.equal(status, failures.length ? 101 : 0, phase)
  const lines = stdout.split(/\r?\n/)
  assert.ok(lines.includes('running ' + cases.size + ' tests'), phase)
  const result = failures.length ? 'FAILED' : 'ok'
  const counts = cases.size - failures.length + ' passed; ' + failures.length + ' failed;'
  assert.ok(stdout.includes('test result: ' + result + '. ' + counts), phase)
  for (const [test, marker] of cases) {
    const failed = failures.includes(test)
    assert.ok(lines.includes('test ' + test + ' ... ' + (failed ? 'FAILED' : 'ok')), test)
    if (!failed) continue
    // Require this test's own panic, not a substring of another case's marker.
    const panic = lines.findIndex(
      (line) => line.startsWith("thread '" + test + "' ") && line.includes('panicked at '),
    )
    assert.ok(panic >= 0, 'Expected panic from ' + test)
    assert.equal(lines[panic + 1], marker, test)
  }
}

try {
  mkdirSync(native, { recursive: true })
  for (const name of ['src', 'icons', 'build.rs', 'Cargo.toml', 'Cargo.lock', 'tauri.conf.json'])
    cpSync(join(source, name), join(native, name), { recursive: true })
  cpSync(join(root, 'apps/desktop/package.json'), join(temp, 'desktop/package.json'))
  cpSync(join(root, 'apps/web/dist'), join(temp, 'web/dist'), { recursive: true })
  const toml = readFileSync(manifest, 'utf8')
  assert.ok(toml.includes('name = "AstralGraphics"'))
  writeFileSync(manifest, toml.replace('name = "AstralGraphics"', 'name = "' + bin + '"'))
  const path = join(native, 'src/transfer.rs')
  const original = readFileSync(path, 'utf8')
  const commit = /(let result = file\.finish\(\);)(\r?\n[ \t]*)(drop\(guard\);)/g
  const identity = /matches!\(self, Self::Picking\(key\) if key == id\)/g
  assert.equal(original.match(commit)?.length, 1, 'Expected one production commit site')
  assert.equal(original.match(identity)?.length, 1, 'Expected one Picking identity check')
  run('baseline')
  try {
    writeFileSync(path, original.replace(commit, '$3$2$1'))
    run('early-drop', [chunks, small])
    writeFileSync(path, original.replace(identity, 'matches!(self, Self::Picking(_))'))
    run('ignore-picking-id', [picking])
  } finally {
    writeFileSync(path, original)
    run('restored')
  }
} finally {
  assert.equal(dirname(temp), dist)
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
}
log('PASS', 'detected', ...cases.values())
