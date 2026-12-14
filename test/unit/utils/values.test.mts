import { expect, it } from 'vitest'
import {
  errorMessage,
  isErrnoException,
  parseJson,
} from '../../../src/utils/values.mts'

it('recognizes an Error with a string code', () => {
  expect(isErrnoException(Object.assign(new Error(), { code: 'EPIPE' }))).toBe(
    true,
  )
  for (const value of [
    { code: 'EPIPE' },
    new Error(),
    Object.assign(new Error(), { code: 42 }),
  ])
    expect(isErrnoException(value)).toBe(false)
})
it('extracts usable messages and provides a fallback', () => {
  for (const value of [new Error('reason'), 'reason'])
    expect(errorMessage(value)).toBe('reason')
  for (const value of [new Error(), '', undefined])
    expect(errorMessage(value)).toBe('Unknown error')
})
it('reads UTF-8 JSON with a byte order mark', () => {
  expect(parseJson(Buffer.from('\uFEFF{"count":2}'))).toEqual({ count: 2 })
})
