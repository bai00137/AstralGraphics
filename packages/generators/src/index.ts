import { contours, globe, terrain } from './surfaces'
import { streams } from './streams'
import type { GeneratorInfo } from '@astral/core'
import { concentricCircles, circularScale } from './circles'
import { dotMatrix, hudLines } from './rows'
import { radialArray } from './radial'
import { halftone, waves, repeatLines, squareGrid } from './fields'
import { polygonGrid, basicShapes, nestedShapes, rays, starRing } from './forms'
import { barcode, mockCode, ascii, extrusion } from './signals'

export { concentricCircles, circularScale, dotMatrix, radialArray, hudLines }
export {
  halftone,
  barcode,
  waves,
  repeatLines,
  polygonGrid,
  basicShapes,
  nestedShapes,
  squareGrid,
  rays,
  starRing,
  mockCode,
  ascii,
  extrusion,
  contours,
  globe,
  terrain,
  streams,
}

export function createCatalog<T extends GeneratorInfo>(
  entries: readonly T[],
): ReadonlyMap<string, T> {
  const catalog = new Map<string, T>()
  for (const entry of entries) {
    if (!/^[a-z][a-z0-9-]*$/.test(entry.id)) throw new Error('Invalid generator ID: ' + entry.id)
    if (catalog.has(entry.id)) throw new Error('Duplicate generator ID: ' + entry.id)
    catalog.set(entry.id, entry)
  }
  return catalog
}

export const catalog = createCatalog([
  concentricCircles,
  circularScale,
  dotMatrix,
  radialArray,
  hudLines,
  halftone,
  barcode,
  waves,
  repeatLines,
  polygonGrid,
  basicShapes,
  nestedShapes,
  squareGrid,
  rays,
  starRing,
  mockCode,
  ascii,
  extrusion,
  contours,
  globe,
  terrain,
  streams,
])
