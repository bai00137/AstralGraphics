export function fields(
  value: unknown,
  keys: string[],
  label = '图版',
): asserts value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    throw new TypeError(label + '字段缺失或包含未知字段')
}
