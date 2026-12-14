/**
 * @file Full-scan record iterators release unread and interrupted responses.
 */

import { PassThrough, Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'

import { createSdkApiContext } from '../../src/api-client.mts'
import { MAX_RESPONSE_SIZE } from '../../src/constants.mts'
import {
  getOrgFullScanV1,
  iterateFullScanV1Records,
  parseFullScanFailure,
  parseFullScanProcessing,
  readFullScanResponseText,
} from '../../src/full-scan-results-v1.mts'

import type { SocketSdkHttpResponse as HttpResponse } from '../../src/types/http.mts'

describe('unstarted full-scan iterator cleanup', () => {
  it.each(['return', 'throw'] as const)(
    'closes a direct unread response on %s',
    async operation => {
      const raw = new PassThrough()
      const response = { rawResponse: raw } as unknown as HttpResponse
      const iterator = iterateFullScanV1Records(response)
      if (operation === 'return') {
        expect(await iterator.return(undefined)).toMatchObject({ done: true })
      } else {
        await expect(
          iterator.throw(new Error('Consumer stopped')),
        ).rejects.toBeInstanceOf(Error)
      }
      expect(raw.destroyed).toBe(true)
    },
  )
})

describe('closeable generator completion', () => {
  it('disposes an unread response', async () => {
    const raw = new PassThrough()
    const iterator = iterateFullScanV1Records({
      rawResponse: raw,
    } as unknown as HttpResponse)
    await iterator[Symbol.asyncDispose]()
    expect(raw.destroyed).toBe(true)
  })

  it('closes the response before waiting for a pending read to return', async () => {
    const raw = new PassThrough()
    const iterator = iterateFullScanV1Records({
      rawResponse: raw,
    } as unknown as HttpResponse)
    const pending = iterator.next()
    const rejected = expect(pending).rejects.toBeInstanceOf(Error)
    await iterator.return(undefined)
    await rejected
    expect(raw.destroyed).toBe(true)
  })

  it('releases when parsing fails', async () => {
    const raw = new PassThrough()
    const iterator = iterateFullScanV1Records({
      rawResponse: raw,
    } as unknown as HttpResponse)
    raw.end('{"incomplete":')
    await expect(iterator.next()).rejects.toBeInstanceOf(Error)
    expect(raw.destroyed).toBe(true)
  })
})

describe('full-scan response validation', () => {
  it('requires a v1 URL for custom endpoints', async () => {
    const context = createSdkApiContext({ baseUrl: 'https://custom.test/api/' })
    await expect(
      getOrgFullScanV1(context, 'org', 'scan'),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('Missing v1 API URL') },
    })
  })

  it.each([
    { code: 1, message: 'failure', retryable: true },
    { code: 'failed', message: false, retryable: true },
    { code: 'failed', message: 'failure', retryable: 1 },
  ])('rejects malformed failure details', value => {
    expect(() =>
      parseFullScanFailure(JSON.stringify({ type: 'error', value })),
    ).toThrow('Invalid error value')
  })

  it.each(['"late"', '1e999'])(
    'rejects invalid processing progress %s',
    progress => {
      const body = `{"status":"processing","id":"scan","progress":${progress}}`
      expect(() => parseFullScanProcessing(body)).toThrow('Invalid progress')
    },
  )

  it('reads decoded text chunks and rejects oversized responses', async () => {
    const textResponse = {
      rawResponse: Readable.from(['å', 'b']),
    } as unknown as HttpResponse
    await expect(readFullScanResponseText(textResponse)).resolves.toBe('åb')
    const raw = Readable.from([
      Buffer.alloc(MAX_RESPONSE_SIZE),
      Buffer.from('x'),
    ])
    await expect(
      readFullScanResponseText({ rawResponse: raw } as unknown as HttpResponse),
    ).rejects.toThrow('size limit')
    expect(raw.destroyed).toBe(true)
  })

  it('reads records from a buffered response and rejects malformed records after whitespace', async () => {
    const text = ' \n{"id":"artifact"}\n{}'
    const response = { text: () => text } as HttpResponse
    await expect(readFullScanResponseText(response)).resolves.toBe(text)
    const records = iterateFullScanV1Records(response)
    expect((await records.next()).value).toEqual({ id: 'artifact' })
    await expect(records.next()).rejects.toThrow('Invalid NDJSON record')
  })
})
