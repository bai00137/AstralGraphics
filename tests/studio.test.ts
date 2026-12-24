import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, it, expect } from 'vitest'
type Layer = Record<string, number | string | boolean>
type Engine = {
  fresh: (k: number) => Layer
  pattern: (l: Layer, id: number) => string
  schema: (k: number) => Record<string, [string, number, number, number, number]>
}
const source = readFileSync(
  new URL('../prototypes/v002-studio/scripts/geometry.js', import.meta.url),
  'utf8',
)
const engine: Engine = runInNewContext(source + ';window.graphics', { window: {} })
describe('图录工作台', () => {
  for (let k = 0; k < 8; k++) {
    it('图版 ' + (k + 1) + ' 的边界、复现和导出隔离', () => {
      const l = engine.fresh(k)
      for (const [key, [, min, max, , value]] of Object.entries(engine.schema(k))) {
        expect(l[key]).toBe(value)
        expect(value).toBeGreaterThanOrEqual(min)
        expect(value).toBeLessThanOrEqual(max)
        for (const edge of [min, max])
          expect(engine.pattern({ ...l, [key]: edge }, 0)).not.toMatch(/NaN|undefined|Infinity/)
      }
      const sample = { ...l, jitter: 10 }
      const result = engine.pattern(sample, 0)
      expect(engine.pattern(sample, 0)).toBe(result)
      expect(engine.pattern({ ...sample, seed: 203 }, 0)).not.toBe(result)
      expect(result).not.toMatch(/paperdots|data-drag|FIG\./)
    })
  }
})
