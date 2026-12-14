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

export function getPurlFileList(
  context: SdkApiContext,
  purl: string,
): Promise<SocketSdkGenericResult<PurlFileListData>> {
  return requestSdkJson<PurlFileListData>(context, {
    path: `purl/file-list/${encodeURIComponent(purl)}`,
  })
}
