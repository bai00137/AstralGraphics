export type Point = { readonly x: number; readonly y: number }
type Round = { readonly cx: number; readonly cy: number; readonly r: number }
type Stroke = { readonly weight: number }
export type CubicSegment = { readonly c1: Point; readonly c2: Point; readonly end: Point }
export type Shape =
  | (Round & { readonly kind: 'circle' } & Stroke)
  | (Round & { readonly kind: 'dot' })
  | ({
      readonly kind: 'line'
      readonly x1: number
      readonly y1: number
      readonly x2: number
      readonly y2: number
    } & Stroke)
  | ({ readonly kind: 'polyline'; readonly points: readonly Point[] } & Stroke)
  | { readonly kind: 'bezier'; readonly start: Point; readonly segments: readonly CubicSegment[] }

export interface Geometry {
  readonly opacity: number
  readonly shapes: readonly Shape[]
}
