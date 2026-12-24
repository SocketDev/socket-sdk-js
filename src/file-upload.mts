/**
 * @file Multipart upload transport for Socket API requests.
 */
import { createReadStream } from 'node:fs'
import path from 'node:path'

import { isErrnoException } from './utils/values.mts'
import { httpRequest } from './transport/request.mts'
import { checkedReadPath, normalizePath } from './utils/file-paths.mts'

import { resolveSdkRequestHeaders } from './auth.mts'
import { MAX_RESPONSE_SIZE } from './constants.mts'

import { sanitizeHeaders } from './utils/header-sanitization.mts'

import type formDataExternal from './external/form-data'
import type { RequestOptions, RequestOptionsWithHooks } from './types/core.mts'
import type { SocketSdkHttpResponse as HttpResponse } from './types/http.mts'
import type { ReadStream } from 'node:fs'
import type { Readable } from 'node:stream'

/**
 * Structural type for the multipart form the SDK builds. Deliberately NOT the
 * `form-data` package's own type: the runtime class ships inside the bundle
 * (see `getFormData`), and the published declarations must not import a
 * package consumers never install. `pipe` and `getHeaders` stay on the
 * shape because the HTTP layer duck-types stream bodies through them.
 */
export interface MultipartForm {
  append(
    name: string,
    value: unknown,
    options?:
      | { contentType?: string | undefined; filename?: string | undefined }
      | undefined,
  ): void
  getHeaders(): Record<string, string>
  pipe<T>(destination: T): T
}

export type MultipartFormConstructor = new () => MultipartForm

export function createRequestBodyForBlobs(
  entries: Array<{ absPath: string; hash: string; name: string }>,
  fromManifest = false,
): MultipartForm {
  if (fromManifest) {
    for (const entry of entries) {
      checkedReadPath(entry.absPath)
    }
  }
  const FormDataCtor = getFormData()
  const form = new FormDataCtor()
  for (let i = 0, { length } = entries; i < length; i += 1) {
    const entry = entries[i]!
    const stream = openFileReadStreamOrThrow(entry.absPath)
    form.append(`sha256:${entry.hash}`, stream, {
      contentType: 'application/octet-stream',
      filename: entry.name,
    })
  }
  return form
}

export function createRequestBodyForFilepaths(
  filepaths: string[],
  basePath: string,
  readPaths?: ReadonlyMap<string, string>,
): MultipartForm {
  const targets = readPaths
    ? filepaths.map(filepath => checkedReadPath(readPaths.get(filepath)))
    : filepaths
  const FormDataCtor = getFormData()
  const form = new FormDataCtor()
  for (let i = 0, { length } = filepaths; i < length; i += 1) {
    const absPath = filepaths[i]!
    const relPath = normalizePath(path.relative(basePath, absPath))
    const filename = path.basename(absPath)
    const stream = openFileReadStreamOrThrow(targets[i]!)
    form.append(relPath, stream, {
      contentType: 'application/octet-stream',
      filename,
    })
  }
  return form
}

export async function createUploadRequest(
  baseUrl: string,
  urlPath: string,
  form: MultipartForm,
  options?: RequestOptionsWithHooks | undefined,
): Promise<HttpResponse> {
  const { hooks, ...rawOpts } = {
    __proto__: null,
    ...options,
  } as unknown as RequestOptionsWithHooks
  const opts = { __proto__: null, ...rawOpts } as unknown as RequestOptions
  opts.headers = await resolveSdkRequestHeaders({ ...options, ...opts })
  const url = new URL(urlPath, baseUrl).toString()
  const method = 'POST'
  const startTime = Date.now()

  const headers = {
    ...(opts.headers as Record<string, string>),
  }

  if (hooks?.onRequest) {
    hooks.onRequest({
      method,
      url,
      headers: sanitizeHeaders(headers),
      timeout: opts.timeout,
    })
  }

  try {
    const response = await httpRequest(url, {
      method,
      body: form as unknown as Readable,
      httpAgent: opts.httpAgent,
      httpsAgent: opts.httpsAgent,
      headers,
      maxResponseSize: MAX_RESPONSE_SIZE,
      timeout: opts.timeout,
      signal: opts.signal,
    })

    if (hooks?.onResponse) {
      hooks.onResponse({
        method,
        url,
        duration: Date.now() - startTime,
        status: response.status,
        statusText: response.statusText,
        headers: sanitizeHeaders(response.headers),
      })
    }

    return response
  } catch (e) {
    if (hooks?.onResponse) {
      hooks.onResponse({
        method,
        url,
        duration: Date.now() - startTime,
        error: e as Error,
      })
    }
    throw e
  }
}

/**
 * Open a read stream for `absPath`, translating a synchronous open failure
 * into an actionable error message. Shared by both multipart body builders so
 * the error-message shape (and the coverage-ignore justification) lives in
 * one place.
 */
// The emitted bundle is CJS, so `require` is real at runtime; this declaration
// only teaches tsgo about it (`.mts` sources have no ambient `require`).
declare const require: (id: string) => unknown

// Lazy, memoized form-data, vendored through `src/external/` the way
// socket-lib handles its externals: a type-only import for the shape plus a
// static relative `require` inside the accessor, resolved against the
// separately built self-contained `dist/external/form-data.js` bundle.
//
// The require must stay LAZY because form-data requires node:http/https at its
// own module scope, binding the native HTTPParser at eval and making every SDK
// importer hostile to V8 startup snapshots (`--build-snapshot` aborts on the
// unserializable [Foreign] handles). Only the two multipart builders above
// construct it, so evaluation defers to the first upload.
//
// The require must also stay a STATIC RELATIVE LITERAL pointing at a file that
// ships in the package, so a consumer bundler (socket-cli's rollup) can
// resolve and inline it. The previous `createRequire(...)('form-data')` was
// invisible to bundlers, so the bare specifier survived into published output
// with form-data neither bundled nor declared — every fresh install threw
// "Cannot find module 'form-data'" on its first upload, which took a
// customer's CI down (CE-356).
let formDataCtor: MultipartFormConstructor | undefined
export function getFormData(): MultipartFormConstructor {
  if (formDataCtor === undefined) {
    formDataCtor = require('./external/form-data.js') as typeof formDataExternal
  }
  return formDataCtor
}

export function openFileReadStreamOrThrow(absPath: string): ReadStream {
  try {
    return createReadStream(absPath, { highWaterMark: 1024 * 1024 })
  } catch (e) {
    /* c8 ignore start - createReadStream throws synchronously only for type validation errors; file system errors (ENOENT, EISDIR) are emitted asynchronously */
    let message = `Failed to read file: ${absPath}`
    if (isErrnoException(e)) {
      if (e.code === 'ENOENT') {
        message += '\n→ File does not exist. Check the file path and try again.'
      } else if (e.code === 'EACCES') {
        message += `\n→ Permission denied. Run: chmod +r "${absPath}"`
      } else if (e.code === 'EISDIR') {
        message += '\n→ Expected a file but found a directory.'
      } else if (e.code) {
        message += `\n→ Error code: ${e.code}`
      }
    }
    throw new Error(message, { cause: e })
    /* c8 ignore stop */
  }
}
