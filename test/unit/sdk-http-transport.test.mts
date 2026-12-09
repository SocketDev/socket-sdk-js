/**
 * @file Unit tests for the SDK-owned Node and browser transports.
 */
import { Agent as HttpAgent, createServer } from 'node:http'
import { Agent as HttpsAgent } from 'node:https'
import { gzipSync } from 'node:zlib'

import { expect, it, vi } from 'vitest'

import { httpRequest as browserRequest } from '../../src/transport/request-browser.mts'
import { httpRequest } from '../../src/transport/request.mts'

import type { RequestListener } from 'node:http'

async function withServer(
  handler: RequestListener,
  use: (url: string) => Promise<void>,
): Promise<void> {
  const server = createServer(handler)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing server port')
    await use(`http://127.0.0.1:${address.port}`)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
}

it('buffers gzip responses, enforces byte limits, and preserves raw streams', async () => {
  const json = JSON.stringify({ ok: true, padding: 'x'.repeat(256) })
  await withServer(
    (req, res) => {
      if (req.url === '/stream') res.end(json)
      else
        res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(json))
    },
    async url => {
      expect((await httpRequest(url)).json()).toEqual(JSON.parse(json))
      await expect(httpRequest(url, { maxResponseSize: 8 })).rejects.toThrow(
        'maximum size',
      )
      await expect(httpRequest(url, { maxResponseSize: 128 })).rejects.toThrow()
      const response = await httpRequest(`${url}/stream`, {
        stream: true,
        maxResponseSize: 8,
      })
      const chunks: Buffer[] = []
      for await (const chunk of response.rawResponse as AsyncIterable<Buffer>)
        chunks.push(chunk)
      expect(Buffer.concat(chunks).toString('utf8')).toBe(json)
    },
  )
})

it('strips credentials when a redirect changes origin', async () => {
  await withServer(
    (req, res) => res.end(JSON.stringify(req.headers)),
    async destination => {
      await withServer(
        (_req, res) => res.writeHead(302, { location: destination }).end(),
        async origin => {
          const result = await httpRequest(origin, {
            headers: {
              Authorization: 'Bearer test',
              Cookie: 'session=test',
              Cookie2: 'session2=test',
              Host: 'original.test',
              'Proxy-Authorization': 'Basic test',
              'X-Test': 'kept',
            },
          })
          expect(result.json()).toMatchObject({ 'x-test': 'kept' })
          expect(result.json()).not.toHaveProperty('authorization')
          expect(result.json()).not.toHaveProperty('cookie')
          expect(result.json()).not.toHaveProperty('cookie2')
          expect(result.json()).not.toHaveProperty('proxy-authorization')
          expect(result.json()).toHaveProperty(
            'host',
            new URL(destination).host,
          )
        },
      )
    },
  )
})

it('uses fetch in the browser and enforces the response limit', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response('{"ok":true}'),
  )
  vi.stubGlobal('fetch', fetch)
  try {
    expect(
      (
        await browserRequest('https://example.test', {
          httpAgent: new HttpAgent(),
          httpsAgent: new HttpsAgent(),
        })
      ).json(),
    ).toEqual({ ok: true })
    const [, init] = fetch.mock.calls[0]!
    expect(init).not.toHaveProperty('agent')
    expect(init).not.toHaveProperty('httpAgent')
    expect(init).not.toHaveProperty('httpsAgent')
    await expect(
      browserRequest('https://example.test', { maxResponseSize: 3 }),
    ).rejects.toThrow('maximum size')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('rejects when a Node server does not send response headers in time', async () => {
  await withServer(
    () => {},
    async url => {
      await expect(httpRequest(url, { timeout: 25 })).rejects.toThrow(
        'request timed out',
      )
    },
  )
})
