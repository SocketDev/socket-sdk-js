import { Readable } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { httpRequest } from '../../../src/transport/request-browser.mts'

afterEach(() => vi.unstubAllGlobals())
it('forwards options and returns an empty buffer for a bodyless response', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  const options = {
    method: 'POST',
    headers: { 'x-test': 'yes' },
    body: 'hello',
  }
  const response = await httpRequest('https://example.test', options)
  expect(fetch).toHaveBeenCalledWith('https://example.test', {
    ...options,
    signal: expect.any(AbortSignal),
  })
  expect(response.arrayBuffer().byteLength).toBe(0)
})
it('rejects unsupported streaming uploads before fetching', async () => {
  await expect(
    httpRequest('https://example.test', { body: Readable.from([]) }),
  ).rejects.toThrow('Streaming uploads')
})
it('propagates cancellation before and during fetch and on timeout', async () => {
  vi.stubGlobal(
    'fetch',
    (_: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => {
        if (signal.aborted) reject(signal.reason)
        else
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
      }),
  )
  const controller = new AbortController()
  const pending = httpRequest('https://example.test', {
    signal: controller.signal,
  })
  controller.abort(new Error('cancelled'))
  await expect(pending).rejects.toThrow('cancelled')
  await expect(
    httpRequest('https://example.test', { signal: controller.signal }),
  ).rejects.toThrow('cancelled')
  await expect(
    httpRequest('https://example.test', { timeout: 1 }),
  ).rejects.toThrow('timed out')
})
