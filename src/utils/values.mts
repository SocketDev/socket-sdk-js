/**
 * @file Value checks and JSON parsing used by the SDK.
 */
export const UNKNOWN_ERROR = 'Unknown error'

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (!isObject(value)) return false
  const prototype = Object.getPrototypeOf(value) as unknown
  return prototype === null || prototype === Object.prototype
}

export function isError(value: unknown): value is Error {
  return value instanceof Error
}

export function isErrnoException(
  value: unknown,
): value is NodeJS.ErrnoException {
  return isError(value) && 'code' in value && typeof value.code === 'string'
}

export function errorMessage(error: unknown): string {
  if (isError(error)) return error.message || UNKNOWN_ERROR
  return typeof error === 'string' && error ? error : UNKNOWN_ERROR
}

export function parseJson(
  input: string | Buffer,
  options?: { throws?: boolean },
): unknown {
  const text = typeof input === 'string' ? input : input.toString('utf8')
  try {
    return JSON.parse(
      text.charCodeAt(0) === 0xfeff ? text.slice(1) : text,
    ) as unknown
  } catch (error) {
    if (options?.throws !== false) throw error
    return undefined
  }
}
