/**
 * @file Options shared by the Node and browser HTTP transports.
 */
import type { Readable } from 'node:stream'

export interface SdkHttpRequestOptions {
  body?: string | Readable | undefined
  headers?: Record<string, string> | undefined
  maxResponseSize?: number | undefined
  method?: string | undefined
  signal?: AbortSignal | undefined
  stream?: boolean | undefined
  timeout?: number | undefined
}
