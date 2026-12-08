/**
 * @file Tests for streaming behavior in SocketSdk download/stream methods.
 */
import { IncomingMessage as HttpResponse } from 'node:http'
import { Socket } from 'node:net'
import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  SocketSdk,
  createQueryErrorResult,
} from '../../src/socket-sdk-class.mts'
import * as httpClient from '../../src/http-client.mts'
import { httpRequest as browserRequest } from '../../src/transport/request-browser.mts'
import { setupLocalHttpServer } from '../utils/local-server.mts'

import type { IncomingMessage, ServerResponse } from 'node:http'
import { safeDelete } from '../../scripts/utils/files.mts'

describe('SocketSdk - Streaming downloads', () => {
  let tmpDir: string

  const getBaseUrl = setupLocalHttpServer(
    (_req: IncomingMessage, res: ServerResponse) => {
      const body = Buffer.alloc(200, 'x')
      res.writeHead(200, {
        'Content-Length': body.length,
        'Content-Type': 'application/octet-stream',
      })
      res.end(body)
    },
  )

  beforeEach(() => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), 'sdk-stream-test-'))
  })

  afterEach(async () => {
    await safeDelete(tmpDir)
  })

  it('should stream downloadOrgFullScanFilesAsTar to file', async () => {
    const client = new SocketSdk('test-token', {
      baseUrl: `${getBaseUrl()}/v0/`,
      retries: 0,
    })
    const outputPath = path.join(tmpDir, 'output.tar')

    const result = await client.downloadOrgFullScanFilesAsTar(
      'test-org',
      'scan-123',
      outputPath,
    )

    expect(result.success).toBe(true)
    const content = readFileSync(outputPath)
    expect(content.length).toBe(200)
  })

  it('should stream streamFullScan to file', async () => {
    const client = new SocketSdk('test-token', {
      baseUrl: `${getBaseUrl()}/v0/`,
      retries: 0,
    })
    const outputPath = path.join(tmpDir, 'scan-output.json')

    const result = await client.streamFullScan('test-org', 'scan-456', {
      output: outputPath,
    })

    expect(result.success).toBe(true)
    const content = readFileSync(outputPath)
    expect(content.length).toBe(200)
  })

  it('should stream streamFullScan to stdout', async () => {
    const client = new SocketSdk('test-token', {
      baseUrl: `${getBaseUrl()}/v0/`,
      retries: 0,
    })

    const chunks: Buffer[] = []
    const origWrite = process.stdout.write
    process.stdout.write = ((chunk: unknown): boolean => {
      if (Buffer.isBuffer(chunk)) {
        chunks.push(chunk)
      }
      return true
    }) as typeof process.stdout.write

    try {
      const result = await client.streamFullScan('test-org', 'scan-789', {
        output: true,
      })

      expect(result.success).toBe(true)
      expect(Buffer.concat(chunks).length).toBe(200)
    } finally {
      process.stdout.write = origWrite
    }
  })
})

describe('SocketSdk query failures', () => {
  it.each([
    [
      new SyntaxError('Invalid JSON response:\ntruncated\n→ parser stopped'),
      'truncated',
    ],
    [new SyntaxError('unexpected end of input'), ''],
  ] as const)(
    'includes the response preview from a legacy JSON parser',
    (error, preview) => {
      expect(createQueryErrorResult(error)).toMatchObject({
        success: false,
        error: 'Server returned invalid JSON',
        status: 0,
        cause: `Please report this. JSON.parse threw an error over the following response: \`${preview}\``,
      })
    },
  )

  it.each([undefined, new Error(' ')])(
    'describes errors without a usable cause',
    error => {
      expect(createQueryErrorResult(error)).toMatchObject({
        success: false,
        status: 0,
        error: 'API request failed',
        cause: 'Unknown error',
      })
    },
  )
})

describe('SocketSdk API responses', () => {
  const origin = setupLocalHttpServer((req, res) => {
    if (req.url?.includes('threat-feed'))
      res.writeHead(403).end('{"message":"feed access denied"}')
    else if (req.url?.includes('license-policy'))
      res.end('null\ninvalid\n{"name":"fixture"}\n')
    else res.writeHead(404).end()
  })
  it.each(['organization', 'global'])(
    'returns the denied %s threat-feed response',
    async scope => {
      const sdk = new SocketSdk('token', {
        baseUrl: origin() + '/v0/',
        retries: 0,
      })
      const result =
        scope === 'global'
          ? await sdk.getThreatFeedItems()
          : await sdk.getOrgThreatFeedItems('fixture')
      expect(result).toMatchObject({ success: false, status: 403 })
    },
  )
  it('omits invalid and non-object license policy records', async () => {
    const sdk = new SocketSdk('token', {
      baseUrl: origin() + '/v0/',
      retries: 0,
    })
    expect(await sdk.licensePolicy({})).toMatchObject({
      success: true,
      data: [{ name: 'fixture' }],
    })
  })
})

describe('SocketSdk patch transports', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('downloads from the configured public blob origin by default', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('patch contents'))
    vi.stubGlobal('fetch', fetch)
    vi.spyOn(httpClient, 'createGetRequest').mockImplementation((base, path) =>
      browserRequest(base + path),
    )
    expect(await new SocketSdk('token').downloadPatch('hash')).toBe(
      'patch contents',
    )
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'https://socketusercontent.com/blob/hash',
    )
  })

  it('streams buffered browser responses without a raw Node response', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response('{"name":"first"}\n{"name":"second"}')),
    )
    vi.spyOn(httpClient, 'createGetRequest').mockImplementation((base, path) =>
      browserRequest(base + path),
    )
    const sdk = new SocketSdk('token', { retries: 0 })
    const reader = (
      await sdk.streamPatchesFromScan('fixture', 'scan')
    ).getReader()
    expect(await reader.read()).toEqual({
      done: false,
      value: { name: 'first' },
    })
    expect(await reader.read()).toEqual({
      done: false,
      value: { name: 'second' },
    })
    expect((await reader.read()).done).toBe(true)
  })

  it('destroys the pending Node response when its consumer cancels', async () => {
    const raw = new HttpResponse(new Socket())
    raw.push(Buffer.from('{"name":"first"}\n'))
    const response = {
      rawResponse: raw,
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: {},
      body: Buffer.alloc(0),
      text: () => '',
      arrayBuffer: () => new ArrayBuffer(0),
      json: () => ({}),
    }
    vi.spyOn(httpClient, 'createGetRequest').mockResolvedValue(response)
    const reader = (
      await new SocketSdk('token').streamPatchesFromScan('fixture', 'scan')
    ).getReader()
    expect((await reader.read()).value).toEqual({ name: 'first' })
    await reader.cancel()
    expect(raw.destroyed).toBe(true)
  })
})
