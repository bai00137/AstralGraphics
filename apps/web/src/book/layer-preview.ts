import type { ParameterFile } from '@astral/exporters'
import { catalog } from '@astral/generators'
import { renderSvgElements } from '@astral/renderer'
import type { Geometry } from '@astral/core'

type Preview = { key: string; geometry: Geometry; markup: string }

// The preview is in design coordinates. Width, height and scale affect
// export only. Compare sampled parameters so hidden drivers invalidate it.
export function createLayerPreview() {
  let current: Preview | undefined
  let previous: Preview | undefined
  return (file: ParameterFile, active: boolean) => {
    if (!active) previous = undefined
    const { generatorId, seed, parameters, frame } = file
    const key = JSON.stringify([generatorId, seed, parameters, frame.color])
    if (current?.key === key) return current
    const hit = previous?.key === key ? previous : undefined
    previous =
      active &&
      current &&
      current.geometry.shapes.length <= 2500 &&
      current.markup.length <= 512 * 1024
        ? current
        : undefined
    if (hit) return (current = hit)
    const geometry = catalog.get(generatorId)!.run(parameters, seed)
    current = { key, geometry, markup: renderSvgElements(geometry, frame.color) }
    return current
  }
}
