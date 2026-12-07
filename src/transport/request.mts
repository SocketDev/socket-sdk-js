/**
 * @file Node HTTP transport for Socket API requests.
 */
import http from 'node:http'
import https from 'node:https'
import { promisify } from 'node:util'
import { brotliDecompress, gunzip } from 'node:zlib'

import type { IncomingMessage } from 'node:http'
import type { SdkHttpRequestOptions } from './options.mts'
import type { SocketSdkHttpResponse } from '../types/http.mts'

const decodeGzip = promisify(gunzip)
const decodeBrotli = promisify(brotliDecompress)
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const BODY_HEADERS = new Set([
  'content-encoding',
  'content-language',
  'content-length',
  'content-location',
  'content-type',
  'expect',
  'trailer',
  'transfer-encoding',
])
const PRIVATE_HEADERS = new Set([
  'authorization',
  'cookie',
  'cookie2',
  'host',
  'proxy-authenticate',
  'proxy-authorization',
])

const NETWORK_ERRORS: Record<string, string> = {
  ECONNREFUSED:
    'Connection refused. Check network connectivity and firewall settings.',
  ECONNRESET: 'Connection reset by server. Try the request again.',
  ENOTFOUND:
    'DNS lookup failed. Check your Internet connection and DNS settings.',
  EPIPE: 'Broken pipe. Check authentication credentials and permissions.',
  ETIMEDOUT: 'Connection timed out. Check network connectivity and retry.',
  CERT_HAS_EXPIRED:
    'SSL/TLS certificate error. Check the system clock and CA certificates.',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE:
    'SSL/TLS certificate error. Check the system clock and CA certificates.',
}

export function send(
  url: URL,
  options: SdkHttpRequestOptions,
): Promise<IncomingMessage> {
  const {
    body,
    httpAgent,
    httpsAgent,
    method = 'GET',
    signal,
    stream,
    timeout = 30_000,
  } = options
  const headers = {
    ...(stream ? {} : { 'Accept-Encoding': 'gzip, br' }),
    ...(typeof body === 'object' &&
    'getHeaders' in body &&
    typeof body.getHeaders === 'function'
      ? (body.getHeaders() as Record<string, string>)
      : {}),
    ...options.headers,
  }
  const transport = url.protocol === 'https:' ? https : http

  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        agent: url.protocol === 'https:' ? httpsAgent : httpAgent,
        headers,
        hostname: url.hostname.startsWith('[')
          ? url.hostname.slice(1, -1)
          : url.hostname,
        method,
        path: `${url.pathname}${url.search}`,
        port: url.port,
        signal,
        timeout,
      },
      resolve,
    )
    req.on('timeout', () => {
      req.destroy()
      if (typeof body === 'object') body.destroy()
      reject(
        new Error(
          `${method} request timed out after ${timeout}ms: ${url.href}`,
        ),
      )
    })
    req.on('error', (error: NodeJS.ErrnoException) => {
      if (typeof body === 'object') body.destroy()
      const detail = error.code
        ? `\n→ ${NETWORK_ERRORS[error.code] ?? `Error code: ${error.code}`}`
        : ''
      reject(
        new Error(`${method} request failed: ${url.href}${detail}`, {
          cause: error,
        }),
      )
    })
    if (typeof body === 'object') {
      body.once('error', error => req.destroy(error))
      body.pipe(req)
    } else {
      if (body) req.write(body)
      req.end()
    }
  })
}

export async function readBody(
  response: IncomingMessage,
  limit?: number,
): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length
    if (limit !== undefined && size > limit) {
      throw new Error(`Response exceeds maximum size limit (${limit} bytes)`)
    }
    chunks.push(chunk)
  }
  const body = Buffer.concat(chunks)
  if (body.length === 0) return body
  const encoding = response.headers['content-encoding']?.trim().toLowerCase()
  const options =
    limit === undefined ? {} : { maxOutputLength: Math.max(1, limit) }
  if (encoding === 'gzip') return await decodeGzip(body, options)
  if (encoding === 'br') return await decodeBrotli(body, options)
  return body
}

export async function httpRequest(
  input: string,
  options: SdkHttpRequestOptions = {},
): Promise<SocketSdkHttpResponse> {
  let url = new URL(input)
  let requestOptions = options
  let redirects = 0

  // Each hop gets a fresh request so the caller can select an agent for its protocol.
  for (;;) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`Unsupported HTTP protocol: ${url.protocol}`)
    }
    const response = await send(url, requestOptions)
    const status = response.statusCode ?? 0
    const location = response.headers.location
    if (location && REDIRECT_STATUSES.has(status)) {
      const { body, method = 'GET' } = requestOptions
      const verb = method.toUpperCase()
      const dropBody =
        status === 303
          ? verb !== 'GET' && verb !== 'HEAD'
          : (status === 301 || status === 302) && verb === 'POST'

      if (typeof body === 'object') {
        // Redirect responses can arrive before an upload finishes. Stop the
        // source and release the first connection before attempting another.
        body.destroy()
        response.destroy()
        // Fetch permits a one-shot upload to follow a 303 as a bodyless GET.
        if (status !== 303 || !dropBody) {
          throw new Error(
            `Cannot follow HTTP ${status} redirect with a streaming request body`,
          )
        }
      } else {
        response.resume()
      }
      if (redirects >= 5)
        throw new Error('Too many redirects (exceeded maximum: 5)')
      const next = new URL(location, url)
      if (url.protocol === 'https:' && next.protocol !== 'https:') {
        throw new Error(
          `Redirect from HTTPS to HTTP is not allowed: ${next.href}`,
        )
      }

      const crossOrigin = next.origin !== url.origin
      if (dropBody || crossOrigin) {
        const headers = { ...requestOptions.headers }
        for (const key of Object.keys(headers)) {
          const name = key.toLowerCase()
          if (
            (dropBody && BODY_HEADERS.has(name)) ||
            (crossOrigin && PRIVATE_HEADERS.has(name))
          ) {
            delete headers[key]
          }
        }
        requestOptions = dropBody
          ? { ...requestOptions, headers, method: 'GET', body: undefined }
          : { ...requestOptions, headers }
      }
      url = next
      redirects += 1
      continue
    }
    const body = options.stream
      ? Buffer.alloc(0)
      : await readBody(response, options.maxResponseSize)
    const text = () => body.toString('utf8')
    return {
      arrayBuffer: () => new Uint8Array(body).buffer,
      body,
      headers: response.headers,
      json: () => {
        if (options.stream)
          throw new Error('Cannot parse JSON from a streaming response')
        return JSON.parse(text()) as unknown
      },
      ok: status >= 200 && status < 300,
      rawResponse: response,
      status,
      statusText: response.statusMessage ?? '',
      text,
    }
  }
}
