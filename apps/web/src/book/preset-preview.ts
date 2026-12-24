import { catalog } from '@astral/generators'
import type { ParameterFile } from '@astral/exporters'
import { renderSvg } from '@astral/renderer'

// Keep a common design-space crop regardless of the export dimensions.
// Limit encoded characters too, because path-heavy SVGs vary widely in size.
const previews = new Map<string, string>()
const budget = 4 * 1024 * 1024
let used = 0
export function presetPreview(file: ParameterFile, color: string) {
  const { generatorId, generatorVersion, seed, parameters } = file
  const key = JSON.stringify([generatorId, generatorVersion, seed, parameters, color])
  const hit = previews.get(key)
  if (hit) {
    previews.delete(key)
    previews.set(key, hit)
    return hit
  }
  const geometry = catalog.get(generatorId)!.run(parameters, seed)
  const uri = 'data:image/svg+xml,' + encodeURIComponent(renderSvg(geometry, { color }))
  if (uri.length <= budget) {
    for (const [k, v] of previews) {
      if (previews.size < 32 && used + uri.length <= budget) break
      previews.delete(k)
      used -= v.length
    }
    previews.set(key, uri)
    used += uri.length
  }
  return uri
}
