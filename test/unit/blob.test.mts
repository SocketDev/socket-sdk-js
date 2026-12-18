/**
 * @file Tests for the content-addressed blob helpers (src/blob.ts). Covers
 *   single-blob fetch + decode, binary detection, truncation, chunked manifest
 *   reconstruction, manifest error paths, and content-hash verification. The
 *   blob host is mocked with nock so no network is touched. Hashes are derived
 *   from bodies via `blobHashOf` so the requested hash and the served bytes
 *   stay consistent — `verifyHash` is on by default, so a mismatched (fake)
 *   hash would make every fetch throw.
 */

import nock from 'nock'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { blobHashOf, fetchBlob, tryDecodeText } from '../../src/blob.mts'

const HOST = 'https://socketusercontent.com'

// Serve `body` at its own content-address and return that Q-hash, so fetches
// pass the default integrity check. `sPrefix` returns the S-discriminated form
// (same digest body) for chunked-manifest entry points.
function serve(body: string | Uint8Array, sPrefix = false): string {
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
  const qHash = blobHashOf(bytes)
  nock(HOST)
    .get(`/blob/${encodeURIComponent(qHash)}`)
    .reply(200, Buffer.from(bytes))
  return sPrefix ? `S${qHash.slice(1)}` : qHash
}

beforeEach(() => {
  nock.disableNetConnect()
})

afterEach(() => {
  nock.cleanAll()
  nock.enableNetConnect()
})

describe('tryDecodeText', () => {
  it('decodes valid UTF-8', () => {
    expect(tryDecodeText(new TextEncoder().encode('hello'))).toBe('hello')
  })

  it('returns undefined on a NUL byte', () => {
    expect(tryDecodeText(new Uint8Array([104, 0, 105]))).toBeUndefined()
  })

  it('returns undefined on invalid UTF-8', () => {
    expect(tryDecodeText(new Uint8Array([0xff, 0xfe, 0xfd]))).toBeUndefined()
  })
})

describe('blobHashOf', () => {
  it('computes the canonical Q + base64url(sha256) address', () => {
    expect(blobHashOf(new TextEncoder().encode('hello'))).toBe(
      'QLPJNul-wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ',
    )
  })
})

describe('fetchBlob single blob', () => {
  it('fetches and decodes a Q-prefixed text blob', async () => {
    const hash = blobHashOf(new TextEncoder().encode('console.log(1)'))
    nock(HOST)
      .get(`/blob/${encodeURIComponent(hash)}`)
      .reply(200, 'console.log(1)', { 'content-type': 'text/plain' })

    const result = await fetchBlob(hash, { baseUrl: HOST })
    expect(result.binary).toBe(false)
    expect(result.text).toBe('console.log(1)')
    expect(result.truncated).toBe(false)
    expect(result.contentType).toBe('text/plain')
    expect(result.bytes).toBe(14)
  })

  it('flags binary content (NUL byte) without text', async () => {
    const hash = serve(new Uint8Array([0x00, 0x01, 0x02]))

    const result = await fetchBlob(hash, { baseUrl: HOST })
    expect(result.binary).toBe(true)
    expect(result.text).toBe('')
  })

  it('truncates beyond maxBytes', async () => {
    const hash = serve('abcdefghij')

    const result = await fetchBlob(hash, { baseUrl: HOST, maxBytes: 4 })
    expect(result.truncated).toBe(true)
    expect(result.text).toBe('abcd')
    expect(result.bytes).toBe(10)
  })

  it('throws on a non-2xx response', async () => {
    nock(HOST).get('/blob/Qmissing').reply(404, 'not found')
    await expect(fetchBlob('Qmissing', { baseUrl: HOST })).rejects.toThrow(
      /blob fetch 404/,
    )
  })
})

describe('fetchBlob integrity verification', () => {
  it('throws when fetched bytes do not match the requested hash', async () => {
    // Serve mismatched content at a real-looking Q hash.
    const wrongHash = blobHashOf(new TextEncoder().encode('expected'))
    nock(HOST)
      .get(`/blob/${encodeURIComponent(wrongHash)}`)
      .reply(200, 'tampered')
    await expect(fetchBlob(wrongHash, { baseUrl: HOST })).rejects.toThrow(
      /blob integrity check failed/,
    )
  })

  it('skips verification when verifyHash is false', async () => {
    const wrongHash = blobHashOf(new TextEncoder().encode('expected'))
    nock(HOST)
      .get(`/blob/${encodeURIComponent(wrongHash)}`)
      .reply(200, 'tampered')
    const result = await fetchBlob(wrongHash, {
      baseUrl: HOST,
      verifyHash: false,
    })
    expect(result.text).toBe('tampered')
  })
})

describe('fetchBlob chunked blob', () => {
  it('reconstructs an S-prefixed blob from its manifest', async () => {
    const c1 = serve('abc')
    const c2 = serve('def')
    // Manifest body lives at the Q-swapped hash of the S-hash entry point.
    const sHash = serve(
      JSON.stringify({ chunks: [c1, c2], size: 6 }),
      /* sPrefix */ true,
    )

    const result = await fetchBlob(sHash, { baseUrl: HOST })
    expect(result.text).toBe('abcdef')
    expect(result.bytes).toBe(6)
    expect(result.binary).toBe(false)
  })

  it('throws when the manifest is not valid JSON', async () => {
    const sHash = serve('{ not json', true)
    await expect(fetchBlob(sHash, { baseUrl: HOST })).rejects.toThrow(
      /not valid JSON/,
    )
  })

  it('throws when the manifest lacks a chunks array', async () => {
    const sHash = serve(JSON.stringify({ size: 1 }), true)
    await expect(fetchBlob(sHash, { baseUrl: HOST })).rejects.toThrow(
      /missing a valid 'chunks' array/,
    )
  })

  it('stops at maxBytes using offsets when the manifest has no size', async () => {
    // 3 chunks of 3 bytes at offsets 0/3/6, no `size`, maxBytes 4: the chunk
    // at offset 6 holds no returned bytes, so it is never requested. The size
    // is reported as the lower bound 6 (where the skipped chunk starts).
    const a = serve('aaa')
    const b = serve('bbb')
    const sHash = serve(
      JSON.stringify({ chunks: [a, b, 'Qskipped'], offset: [0, 3, 6] }),
      true,
    )
    const fetched: string[] = []

    const result = await fetchBlob(sHash, {
      baseUrl: HOST,
      maxBytes: 4,
      onRequest: url => fetched.push(url),
    })

    expect(result).toMatchObject({ text: 'aaab', bytes: 6, truncated: true })
    expect(fetched.some(url => url.endsWith('/blob/Qskipped'))).toBe(false)
  })

  it('does not fail on an unavailable chunk past maxBytes when size is absent', async () => {
    const good = serve('good')
    const lateChunk = nock(HOST).get('/blob/Qlate').reply(503, 'unavailable')
    const sHash = serve(
      JSON.stringify({ chunks: [good, 'Qlate'], offset: [0, 4] }),
      true,
    )

    const result = await fetchBlob(sHash, { baseUrl: HOST, maxBytes: 4 })

    // The skipped chunk starts exactly at maxBytes, so the lower-bound size
    // equals maxBytes; skipping still marks the result truncated.
    expect(result).toMatchObject({ text: 'good', bytes: 4, truncated: true })
    expect(lateChunk.isDone()).toBe(false)
  })

  it('reports the exact size when no chunk is skipped and size is absent', async () => {
    const a = serve('aaa')
    const b = serve('bbb')
    const sHash = serve(
      JSON.stringify({ chunks: [a, b], offset: [0, 3] }),
      true,
    )

    const result = await fetchBlob(sHash, { baseUrl: HOST, maxBytes: 10 })

    expect(result).toMatchObject({ text: 'aaabbb', bytes: 6, truncated: false })
  })

  it.each([
    ['not starting at 0', [1, 3, 6]],
    ['decreasing', [0, 6, 3]],
    ['fractional', [0, 2.5, 6]],
    ['of the wrong length', [0, 3]],
    ['non-numeric', [0, '3', 6]],
  ])('fetches every chunk when offsets are %s', async (_label, offset) => {
    const a = serve('aaa')
    const b = serve('bbb')
    const c = serve('ccc')
    const sHash = serve(JSON.stringify({ chunks: [a, b, c], offset }), true)

    const result = await fetchBlob(sHash, { baseUrl: HOST, maxBytes: 4 })

    // Unusable offsets: all 3 chunks fetched, so the true size 9 is known.
    expect(result).toMatchObject({ text: 'aaab', bytes: 9, truncated: true })
  })
})

it('uses manifest offsets to omit a chunk starting at the byte limit', async () => {
  const first = serve('abc')
  const sHash = serve(
    JSON.stringify({ chunks: [first, 'Qunneeded'], offset: [0, 3], size: 6 }),
    true,
  )
  const fetched: string[] = []
  const result = await fetchBlob(sHash, {
    baseUrl: HOST,
    maxBytes: 3,
    onRequest: url => fetched.push(url),
  })
  expect(result).toMatchObject({ text: 'abc', bytes: 6, truncated: true })
  expect(fetched).toHaveLength(2)
})

it('passes extra headers, overriding the user agent when requested', async () => {
  const hash = blobHashOf(Buffer.from('ok'))
  nock(HOST, { reqheaders: { 'user-agent': 'override', 'x-test': 'blob' } })
    .get(`/blob/${hash}`)
    .reply(200, 'ok')
  expect(
    (
      await fetchBlob(hash, {
        baseUrl: HOST,
        userAgent: 'default',
        extraHeaders: { 'user-agent': 'override', 'x-test': 'blob' },
      })
    ).text,
  ).toBe('ok')
})

it('includes the requested blob URL in transport errors', async () => {
  nock(HOST).get('/blob/Qoffline').replyWithError('offline')
  await expect(fetchBlob('Qoffline', { baseUrl: HOST })).rejects.toThrow(
    `blob request to ${HOST}/blob/Qoffline failed`,
  )
})

it('keeps the transport error as the cause', async () => {
  nock(HOST)
    .get('/blob/Qrefused')
    .replyWithError(
      Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      }),
    )
  const error = await fetchBlob('Qrefused', { baseUrl: HOST }).catch(
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(Error)
  expect((error as Error).message).toMatch(/^blob request to .* failed: /u)
  let cause: unknown = (error as Error).cause
  const codes: unknown[] = []
  while (cause instanceof Error) {
    codes.push((cause as NodeJS.ErrnoException).code)
    cause = cause.cause
  }
  expect(codes).toContain('ECONNREFUSED')
})
