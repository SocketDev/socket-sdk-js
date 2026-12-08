import * as timers from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { ResponseError } from '../../src/http-client.mts'
import type { SocketSdkHttpResponse } from '../../src/types/http.mts'
import {
  executeSdkWithRetry,
  parseSdkRetryAfter,
} from '../../src/api-retry.mts'

vi.mock('node:timers/promises', { spy: true })
afterEach(() => {
  vi.mocked(timers.setTimeout).mockClear()
})

it('treats a missing operation result as an aborted request without repeating the operation', async () => {
  const operation = vi.fn(async () => undefined)
  await expect(
    executeSdkWithRetry(operation, { retries: 2, retryDelay: 0 }),
  ).rejects.toThrow('Request aborted')
  expect(operation).toHaveBeenCalledTimes(1)
  expect(timers.setTimeout).not.toHaveBeenCalled()
})

it('propagates the caller’s abort reason during backoff without retrying', async () => {
  const controller = new AbortController()
  const reason = new Error('caller cancelled')
  const attempted = Promise.withResolvers<void>()
  const operation = vi.fn(async () => {
    attempted.resolve()
    throw new Error('retry')
  })
  const request = executeSdkWithRetry(operation, {
    retries: 1,
    retryDelay: 60000,
    signal: controller.signal,
  })
  await attempted.promise
  await new Promise<void>(resolve => setImmediate(resolve))
  controller.abort(reason)
  await expect(request).rejects.toBe(reason)
  expect(operation).toHaveBeenCalledTimes(1)
})
it('reads the first Retry-After header when a proxy repeats it', () => {
  expect(parseSdkRetryAfter(['3', '8'])).toBe(3000)
})

function rateLimit(retryAfter: string): ResponseError {
  return new ResponseError({
    status: 429,
    statusText: 'Too Many Requests',
    headers: { 'retry-after': retryAfter },
  } as SocketSdkHttpResponse)
}

it.each([
  ['30', [30_000]],
  ['2147484', [2_147_483_647, 353]],
] as const)(
  'honors Retry-After %s seconds before retrying',
  async (header, expected) => {
    for (const _ of expected)
      vi.mocked(timers.setTimeout).mockResolvedValueOnce(undefined)
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(rateLimit(header))
      .mockResolvedValueOnce('ok')
    await expect(executeSdkWithRetry(operation, { retries: 1 })).resolves.toBe(
      'ok',
    )
    expect(
      vi.mocked(timers.setTimeout).mock.calls.map(([delay]) => delay),
    ).toEqual(expected)
    expect(operation).toHaveBeenCalledTimes(2)
  },
)

it('returns the rate-limit error when the server delay cannot be represented', async () => {
  const error = rateLimit('1e308')
  const operation = vi.fn().mockRejectedValue(error)
  await expect(executeSdkWithRetry(operation, { retries: 1 })).rejects.toBe(
    error,
  )
  expect(operation).toHaveBeenCalledTimes(1)
  expect(timers.setTimeout).not.toHaveBeenCalled()
})
