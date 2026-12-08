/**
 * @file Fetch transport for the browser SDK bundle.
 */
import type { SdkHttpRequestOptions } from './options.mts'
import type { SocketSdkHttpResponse } from '../types/http.mts'

export async function httpRequest(
  url: string,
  {
    body,
    headers,
    maxResponseSize,
    method,
    signal,
    timeout = 30_000,
  }: SdkHttpRequestOptions = {},
): Promise<SocketSdkHttpResponse> {
  if (typeof body === 'object')
    throw new Error('Streaming uploads require Node.js')
  const controller = new AbortController()
  const abort = () => controller.abort(signal?.reason)
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(
    () => controller.abort(new Error('Request timed out')),
    timeout,
  )
  try {
    const res = await fetch(url, {
      ...(body === undefined ? {} : { body }),
      ...(headers === undefined ? {} : { headers }),
      ...(method === undefined ? {} : { method }),
      signal: controller.signal,
    })
    const chunks: Uint8Array[] = []
    let size = 0
    const reader = res.body?.getReader()
    if (reader) {
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        size += chunk.value.length
        if (maxResponseSize !== undefined && size > maxResponseSize) {
          await reader.cancel()
          throw new Error(
            `Response exceeds maximum size limit (${maxResponseSize} bytes)`,
          )
        }
        chunks.push(chunk.value)
      }
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    const text = () => new TextDecoder().decode(bytes)
    const responseHeaders: Record<string, string> = {}
    res.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })
    return {
      arrayBuffer: () => bytes.slice().buffer,
      body: bytes as unknown as Buffer,
      headers: responseHeaders,
      json: () => JSON.parse(text()) as unknown,
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      text,
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
