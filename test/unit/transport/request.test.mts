import http, { IncomingMessage } from 'node:http'
import https from 'node:https'
import { Socket } from 'node:net'
import { PassThrough, Readable, Writable } from 'node:stream'
import { brotliCompressSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpRequest, readBody, send } from '../../../src/transport/request.mts'
import { setupLocalHttpServer } from '../../utils/local-server.mts'

afterEach(() => vi.restoreAllMocks())

function response(data?: Buffer): IncomingMessage {
  const message = new IncomingMessage(new Socket())
  if (data) message.push(data)
  message.push(null)
  return message
}

function stubRequest(
  transport: typeof http | typeof https,
  next: () => IncomingMessage,
) {
  const req = new Writable({
    write(_chunk, _encoding, done) {
      done()
    },
  })
  const mock = vi.spyOn(transport, 'request').mockImplementation(((
    _options: unknown,
    callback: (res: IncomingMessage) => void,
  ) => {
    queueMicrotask(() => callback(next()))
    return req
  }) as typeof http.request)
  return { mock, req }
}

it('decodes brotli with a bounded output size', async () => {
  const plain = Buffer.from('hello'.repeat(20))
  const res = response(brotliCompressSync(plain))
  res.headers['content-encoding'] = ' Br '
  expect(await readBody(res, plain.length)).toEqual(plain)
})
it('handles an IPv6 literal and absent status metadata', async () => {
  const { mock } = stubRequest(http, () => response())
  const result = await httpRequest('http://[::1]:8080')
  expect(mock.mock.calls[0]?.[0]).toMatchObject({
    hostname: '::1',
    port: '8080',
  })
  expect(result.status).toBe(0)
  expect(result.statusText).toBe('')
})
it('rejects unsupported protocols before dispatch and rejects HTTPS downgrades', async () => {
  await expect(httpRequest('file:///tmp/test')).rejects.toThrow(
    'Unsupported HTTP protocol',
  )
  stubRequest(https, () => {
    const res = response()
    res.statusCode = 302
    res.headers.location = 'http://example.test'
    return res
  })
  await expect(httpRequest('https://example.test')).rejects.toThrow(
    'HTTPS to HTTP',
  )
})
it.each(['both', 'http', 'https'] as const)(
  'selects the agent for each redirect hop with %s configured',
  async selection => {
    const httpAgent = selection === 'https' ? undefined : new http.Agent()
    const httpsAgent = selection === 'http' ? undefined : new https.Agent()
    const first = stubRequest(http, () => {
      const res = response()
      res.statusCode = 302
      res.headers.location = 'https://example.test'
      return res
    })
    const second = stubRequest(https, () => response())
    await httpRequest('http://example.test', { httpAgent, httpsAgent })
    expect(first.mock.mock.calls[0]?.[0]).toHaveProperty('agent', httpAgent)
    expect(second.mock.mock.calls[0]?.[0]).toHaveProperty('agent', httpsAgent)
  },
)
it('bounds redirect loops even when the caller supplied no headers', async () => {
  const { mock } = stubRequest(http, () => {
    const res = response()
    res.statusCode = 301
    res.headers.location = 'http://second.test'
    return res
  })
  await expect(httpRequest('http://first.test')).rejects.toThrow(
    'Too many redirects',
  )
  expect(mock).toHaveBeenCalledTimes(6)
})
it('keeps streaming responses out of the JSON parser', async () => {
  stubRequest(http, () => response())
  const result = await httpRequest('http://example.test', { stream: true })
  expect(() => result.json()).toThrow('streaming response')
})
it('destroys the upload stream when a request times out', async () => {
  const req = new PassThrough()
  vi.spyOn(http, 'request').mockReturnValue(
    req as unknown as http.ClientRequest,
  )
  const body = new PassThrough()
  const pending = send(new URL('http://example.test'), { body, timeout: 20 })
  req.emit('timeout')
  await expect(pending).rejects.toThrow('20ms')
  expect(body.destroyed).toBe(true)
})
it('propagates a failing upload to the outgoing request', async () => {
  const req = new PassThrough()
  vi.spyOn(http, 'request').mockReturnValue(
    req as unknown as http.ClientRequest,
  )
  const body = new PassThrough()
  const pending = send(new URL('http://example.test'), { body })
  const error = new Error('upload failed')
  body.destroy(error)
  await expect(pending).rejects.toMatchObject({ cause: error })
  expect(req.destroyed).toBe(true)
})

describe('redirect method and body handling', () => {
  const origin = setupLocalHttpServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    if (req.url !== '/destination') {
      res
        .writeHead(Number(req.url?.slice(1)), { location: '/destination' })
        .end()
      return
    }
    res.end(
      JSON.stringify({
        method: req.method,
        body: Buffer.concat(chunks).toString(),
        headers: req.headers,
      }),
    )
  })

  it.each([
    [301, 'post', 'GET'],
    [302, 'POST', 'GET'],
    [303, 'DELETE', 'GET'],
    [301, 'DELETE', 'DELETE'],
    [302, 'PUT', 'PUT'],
    [307, 'POST', 'POST'],
    [308, 'POST', 'POST'],
  ] as const)('follows %i for %s as %s', async (status, method, expected) => {
    const result = await httpRequest(origin() + '/' + status, {
      method,
      body: 'original',
      headers: {
        'Content-Length': '8',
        'Content-Type': 'text/plain',
        'x-test': 'forwarded',
      },
    })
    const echo = result.json()
    expect(echo).toMatchObject({
      method: expected,
      body: expected === 'GET' ? '' : 'original',
      headers: { 'x-test': 'forwarded' },
    })
    if (expected === 'GET') {
      expect(echo).not.toHaveProperty('headers.content-length')
      expect(echo).not.toHaveProperty('headers.content-type')
    } else {
      expect(echo).toHaveProperty('headers.content-length', '8')
      expect(echo).toHaveProperty('headers.content-type', 'text/plain')
    }
  })

  it.each([300, 304])(
    'returns a %i response with a Location without redirecting',
    async status => {
      const result = await httpRequest(origin() + '/' + status)
      expect(result.status).toBe(status)
      expect(result.headers.location).toBe('/destination')
    },
  )
  it('preserves HEAD when following a 303', async () => {
    const calls: unknown[] = []
    const { mock } = stubRequest(http, () => {
      const res = response()
      calls.push(res)
      res.statusCode = calls.length === 1 ? 303 : 200
      if (res.statusCode === 303) res.headers.location = '/again'
      return res
    })
    await httpRequest('http://example.test', { method: 'HEAD' })
    expect(mock.mock.calls[1]?.[0]).toMatchObject({ method: 'HEAD' })
  })

  it('follows a stream upload with a bodyless GET on 303', async () => {
    const result = await httpRequest(origin() + '/303', {
      method: 'POST',
      body: Readable.from(['one shot']),
      headers: { 'content-type': 'text/plain' },
    })
    expect(result.json()).toMatchObject({ method: 'GET', body: '' })
    expect(result.json()).not.toHaveProperty('headers.content-type')
  })
  it.each([301, 302, 307, 308])(
    'rejects a %i redirect for a one-shot upload',
    async status => {
      await expect(
        httpRequest(origin() + '/' + status, {
          method: 'POST',
          body: Readable.from(['one shot']),
        }),
      ).rejects.toThrow('streaming request body')
    },
  )
})
