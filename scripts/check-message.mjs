import { readFileSync } from 'node:fs'
import process from 'node:process'

const subject = readFileSync(process.argv[2], 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/, 1)[0]
// Preserve Git-generated merge, revert and interactive rebase subjects.
const generated =
  /^(?:Merge (?:branch |remote-tracking branch |pull request |tag |commit )|Revert ".+"$|(?:fixup|squash|amend)! .+)/
const conventional = /^[a-z][a-z0-9-]*(?:\([^()\r\n]+\))?!?: \S/
if (!generated.test(subject) && !conventional.test(subject)) {
  process.stderr.write('提交标题不符合 Conventional Commits。示例：feat(editor): 增加双向翻页\n')
  process.exitCode = 1
}
