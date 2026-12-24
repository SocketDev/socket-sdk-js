/**
 * @file Retry policy shared by Socket API clients.
 */
import { setTimeout as wait } from 'node:timers/promises'

import { SdkAuthenticationError } from './auth.mts'
import { DEFAULT_RETRIES, DEFAULT_RETRY_DELAY } from './constants.mts'
import { ResponseError } from './http-client.mts'
import { ManifestPathError } from './utils/file-paths.mts'

export async function executeSdkWithRetry<T>(
  operation: () => Promise<T>,
  options: SdkRetryOptions = {},
): Promise<T> {
  const { signal } = options
  const retries = Math.max(0, options.retries ?? DEFAULT_RETRIES)
  const maxDelay = 10_000
  let delay = options.retryDelay ?? DEFAULT_RETRY_DELAY
  let result: T
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted()
    try {
      result = await operation()
      break
    } catch (error) {
      if (attempt >= retries) throw error
      signal?.throwIfAborted()
      const retryAfter = getSdkRetryDelay(error)
      let remaining =
        retryAfter ??
        Math.min(delay + Math.floor(Math.random() * delay), maxDelay)
      // An unrepresentable server delay must never become an immediate retry.
      if (remaining > Number.MAX_SAFE_INTEGER) throw error
      try {
        // Node clamps oversized timeouts to 1 ms. Wait in supported chunks.
        do {
          const chunk = Math.min(remaining, 2_147_483_647)
          await wait(chunk, undefined, { signal })
          remaining -= chunk
        } while (remaining > 0)
      } catch (error) {
        signal?.throwIfAborted()
        throw error
      }
      delay = Math.min(delay * 2, maxDelay)
    }
  }
  signal?.throwIfAborted()
  if (result === undefined) throw new Error('Request aborted')
  return result
}

export function getSdkRetryDelay(error: unknown): number | undefined {
  if (
    error instanceof SdkAuthenticationError ||
    error instanceof ManifestPathError
  ) {
    throw error
  }
  if (!(error instanceof ResponseError)) {
    return undefined
  }
  const { status, headers } = error.response
  if (status === 429) {
    return parseSdkRetryAfter(headers['retry-after'])
  }
  if (status >= 400 && status < 500) {
    throw error
  }
  return undefined
}

export interface SdkRetryOptions {
  retries?: number | undefined
  retryDelay?: number | undefined
  signal?: AbortSignal | undefined
}

export function parseSdkRetryAfter(
  header: string | string[] | undefined,
): number | undefined {
  const value = Array.isArray(header) ? header[0] : header
  if (!value) {
    return undefined
  }
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000
  }
  const delay = Date.parse(value) - Date.now()
  return delay > 0 ? delay : undefined
}
