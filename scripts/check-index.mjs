import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, symlinkSync, unlinkSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import process from 'node:process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
function check(cwd) {
  const result = spawnSync('pnpm check', {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      pnpm_config_verify_deps_before_run: 'false',
      npm_config_verify_deps_before_run: 'false',
    },
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
// Normal case: the working tree contains exactly the staged, non-ignored files.
const dirty =
  git('diff', '--name-only', '-z', '--').length ||
  git('ls-files', '--others', '--exclude-standard', '-z').length
if (!dirty) check(process.cwd())
else {
  // Keep unrelated edits and partial hunks intact. Never stash or restore the user's files.
  const temp = mkdtempSync(join(tmpdir(), 'astral-index-'))
  const links = []
  try {
    git('checkout-index', '--all', '--prefix=' + temp.replaceAll('\\', '/') + '/')
    const packages = ['']
    for (const base of ['apps', 'packages']) {
      if (existsSync(join(temp, base)))
        for (const entry of readdirSync(join(temp, base), { withFileTypes: true })) {
          if (entry.isDirectory()) packages.push(join(base, entry.name))
        }
    }
    for (const pkg of packages) {
      const source = resolve(pkg, 'node_modules')
      if (!existsSync(source)) continue
      const dest = join(temp, pkg, 'node_modules')
      symlinkSync(source, dest, 'junction')
      links.push(dest)
    }
    check(temp)
  } finally {
    for (const link of links) unlinkSync(link)
    if (dirname(temp) === resolve(tmpdir())) rmSync(temp, { recursive: true, force: true })
  }
}
