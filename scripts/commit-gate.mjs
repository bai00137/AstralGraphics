import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, lstatSync, readlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import process from 'node:process'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const hash = (value) => createHash('sha256').update(value).digest('hex')
function snapshot() {
  const files = new Map()
  const rows = git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all')
    .split('\0')
    .filter(Boolean)
  if (!rows.length) return files
  const staged = new Map(
    git('ls-files', '--stage', '-z')
      .split('\0')
      .map((line) => {
        const i = line.indexOf('\t')
        return [line.slice(i + 1), line.slice(0, i)]
      }),
  )
  for (const row of rows) {
    const name = row.slice(3),
      path = join(root, name)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    const digest = stat?.isFile()
      ? hash(readFileSync(path))
      : stat?.isSymbolicLink()
        ? hash(readlinkSync(path))
        : '-'
    files.set(hash(name), [row.slice(0, 2), staged.get(name), digest, stat?.mode].join(':'))
  }
  return files
}
function run(event) {
  if (!event.session_id) throw Error('missing session_id')
  const state = join(
    git('rev-parse', '--absolute-git-dir').trim(),
    'astral-turn-' + hash(event.session_id) + '.json',
  )
  const current = snapshot()
  if (event.hook_event_name === 'UserPromptSubmit') {
    writeFileSync(state, JSON.stringify({ baseline: [...current] }), { mode: 0o600 })
    return {}
  }
  if (event.hook_event_name !== 'Stop' || !current.size) return {}
  const data = existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : { baseline: [] }
  const baseline = new Map(data.baseline)
  const changes = [...current].filter(([name, value]) => baseline.get(name) !== value)
  if (!changes.length) return {}
  const fingerprint = hash(JSON.stringify(changes))
  if (
    event.stop_hook_active &&
    data.blocked === fingerprint &&
    /提交受阻[：:]\s*\S+/.test(event.last_assistant_message ?? '')
  ) {
    return {
      systemMessage:
        '仍有未提交差异，自动续办未能解决。请检查 git status；未自动暂存或提交任何文件。',
    }
  }
  writeFileSync(state, JSON.stringify({ ...data, blocked: fingerprint }), { mode: 0o600 })
  return {
    decision: 'block',
    reason:
      'AstralGraphics 检测到未提交差异。请核对 git status、暂存区与本轮任务范围。仅对本轮已授权修改执行项目检查，按文件或片段精确暂存并用 Conventional Commits 本地提交，复核结果再结束。严禁代提交用户改动、覆盖已有暂存、绕过钩子或推送。若用户要求不提交、存在归属不明或检查无法通过，请保护现场，使用“提交受阻：具体原因”明确报告，不得谎称已提交。',
  }
}
try {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  process.stdout.write(JSON.stringify(run(input)))
} catch (error) {
  process.stderr.write('AstralGraphics Git 检查失败：' + error.message + '\n')
  process.exitCode = 2
}
