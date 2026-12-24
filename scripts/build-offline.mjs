/* global URL */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const build = join(root, 'apps/web/dist')
const html = await readFile(join(build, 'index.html'), 'utf8')
async function inline(pattern, tag, escape) {
  const match = html.match(pattern)
  if (!match) throw new Error('找不到单文件构建资源 ' + tag)
  const source = await readFile(join(build, match[1]), 'utf8')
  return [
    match[0],
    '<' + tag + '>' + source.replace(escape, '<\\/') + '</' + tag.split(' ')[0] + '>',
  ]
}
const js = await inline(
  /<script [^>]*src="(\.\/assets\/[^"]+\.js)"><\/script>/,
  'script type="module"',
  /<\/(?=script)/gi,
)
const css = await inline(
  /<link rel="stylesheet" [^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/,
  'style',
  /<\/(?=style)/gi,
)
const page = html.replace(js[0], () => js[1]).replace(css[0], () => css[1])
await mkdir(join(root, 'dist'), { recursive: true })
await writeFile(join(root, 'dist/web-01.html'), page)
