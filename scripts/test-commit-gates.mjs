import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  chmodSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import process from 'node:process'
const cwd = mkdtempSync(join(tmpdir(), 'AG hook test '))
const git = (...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}
const write = (name, body) => writeFileSync(join(cwd, name), body)
const hooks = JSON.parse(readFileSync('.codex/hooks.json', 'utf8')).hooks
function event(hook_event_name, extra = {}) {
  const command = hooks[hook_event_name][0].hooks[0].command
  const r = spawnSync(command, {
    shell: true,
    cwd: join(cwd, 'scripts'),
    input: JSON.stringify({ hook_event_name, session_id: 'test', ...extra }),
    encoding: 'utf8',
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
function rejected(subject, reason) {
  const r = spawnSync('git', ['commit', '-m', subject], { cwd, encoding: 'utf8' })
  assert.notEqual(r.status, 0)
  assert.match(r.stdout + r.stderr, reason)
}
try {
  git('init', '-q')
  git('config', 'user.name', 'Fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'core.hooksPath', '.githooks')
  git('config', 'commit.gpgsign', 'false')
  mkdirSync(join(cwd, 'scripts'))
  mkdirSync(join(cwd, '.githooks'))
  for (const file of [
    '.githooks/pre-commit',
    '.githooks/commit-msg',
    'scripts/check-index.mjs',
    'scripts/check-message.mjs',
    'scripts/commit-gate.mjs',
  ]) {
    copyFileSync(file, join(cwd, file))
    if (file.startsWith('.githooks')) chmodSync(join(cwd, file), 0o755)
  }
  write('package.json', JSON.stringify({ scripts: { check: 'node verify.cjs' } }))
  write(
    'verify.cjs',
    "if(require('fs').readFileSync('sample','utf8').trim()!=='ok') throw Error('QUALITY_FAILURE')",
  )
  write('sample', 'bad')
  git('add', '.')
  write('sample', 'ok')
  rejected('test: staged snapshot', /QUALITY_FAILURE/)
  assert.equal(readFileSync(join(cwd, 'sample'), 'utf8'), 'ok')
  git('add', 'sample')
  rejected('invalid title', /Conventional Commits/)
  git('commit', '-qm', 'test(repo): baseline')
  assert.equal(git('status', '--porcelain'), '')
  assert.deepEqual(event('Stop'), {})
  write('already here', 'user')
  event('UserPromptSubmit')
  assert.deepEqual(event('Stop'), {})
  write('新增 文件', 'agent')
  assert.equal(event('Stop').decision, 'block')
  git('add', '新增 文件')
  assert.equal(event('Stop').decision, 'block')
  assert.equal(
    event('Stop', { stop_hook_active: true, last_assistant_message: 'done' }).decision,
    'block',
  )
  assert.ok(
    event('Stop', { stop_hook_active: true, last_assistant_message: '提交受阻：无法区分改动' })
      .systemMessage,
  )
  git('commit', '-qm', 'fix(gate)!: preserve existing changes')
  assert.deepEqual(event('Stop'), {})
  write('already here', 'changed')
  assert.equal(event('Stop').decision, 'block')
  process.stdout.write(
    'PASS staged checks, invalid and valid subjects, pre-existing, new, edited, staged and blocked changes, clean stop\n',
  )
} finally {
  if (dirname(cwd) === resolve(tmpdir())) rmSync(cwd, { recursive: true, force: true })
}
