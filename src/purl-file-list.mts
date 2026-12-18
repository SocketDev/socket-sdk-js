/**
 * @file Package file listing by PURL. The endpoint is hidden from the public
 *   OpenAPI spec, so these types are hand-written from the depscan route
 *   schema, as in full-scans-v1.mts.
 */
import { requestSdkJson } from './api-client.mts'

import type { SdkApiContext } from './api-client.mts'
import type { SocketSdkGenericResult } from './types/core.mts'

export type PurlFileListEntry =
  | { path: string; type: 'file'; size: number; hash: string }
  | { path: string; type: 'dir'; size?: never; hash?: never }

export type PurlFileListData = { files: PurlFileListEntry[] }

export type PurlFileListOptions = {
  /**
   * Largest response body to accept, in bytes. Defaults to 10 MiB. Raise it
   * for packages with tens of thousands of files.
   */
  maxResponseSize?: number | undefined
}

export function getPurlFileList(
  context: SdkApiContext,
  purl: string,
  options: PurlFileListOptions = {},
): Promise<SocketSdkGenericResult<PurlFileListData>> {
  const { maxResponseSize } = { __proto__: null, ...options } as typeof options
  if (
    maxResponseSize !== undefined &&
    (!Number.isSafeInteger(maxResponseSize) || maxResponseSize < 1)
  ) {
    throw new TypeError(
      'Invalid maxResponseSize in package file listing: expected a positive integer number of bytes.',
    )
  }
  return requestSdkJson<PurlFileListData>(context, {
    path: `purl/file-list/${encodeURIComponent(purl)}`,
    ...(maxResponseSize === undefined ? {} : { maxResponseSize }),
  })
}
