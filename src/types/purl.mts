/**
 * @file PURL request options and discriminated NDJSON response records.
 */

import type { components } from '../../types/api.d.ts'
import type {
  CompactSocketArtifact,
  SocketArtifact,
  SocketSdkGenericResult,
  SocketSdkOptions,
} from './core.mts'

export type PurlComponents = { components: Array<{ purl: string }> }

export type PurlErrorRecord = {
  _type: 'purlError'
  value: components['schemas']['PurlErrorSchema']
}

export type PurlSummaryRecord = {
  _type: 'summary'
  value: components['schemas']['PurlSummarySchema']
}

export type PurlArtifact = SocketArtifact | CompactSocketArtifact

export type PurlRecord = PurlArtifact | PurlErrorRecord | PurlSummaryRecord

export type PurlFetchResult = SocketSdkGenericResult<PurlRecord[]>

export type PurlStreamResult = SocketSdkGenericResult<PurlRecord>

export type PurlResponseMode =
  | 'default'
  | 'compact'
  | 'firewall-check'
  | 'registry-firewall'

export type PublicPurlQuery = {
  actions?: string | undefined
  alerts?: boolean | undefined
  cachedResultsOnly?: boolean | undefined
  compact?: boolean | undefined
  fixable?: boolean | undefined
  licenseattrib?: boolean | undefined
  licensedetails?: boolean | undefined
  mode?: PurlResponseMode | undefined
  notFoundAlerts?: boolean | undefined
  purlErrors?: boolean | undefined
}

export type PublicOrgPurlQuery = PublicPurlQuery & {
  labels?: string | undefined
}

export type PurlQuery = PublicPurlQuery & {
  poll?: boolean | undefined
  summary?: boolean | undefined
  timeoutSec?: number | undefined
}

export type OrgPurlQuery = PurlQuery & {
  labels?: string | undefined
}

export type PurlStreamOptions<Query = PurlQuery> = {
  /**
   * Maximum number of PURLs per request. Defaults to 1,024.
   */
  chunkSize?: number | undefined
  /**
   * Maximum number of concurrent requests. Defaults to 10.
   */
  concurrencyLimit?: number | undefined
  /**
   * Query parameters applied to each batch request.
   */
  queryParams?: Query | undefined
  /**
   * Cancels in-flight requests and stops the stream from scheduling more.
   */
  signal?: AbortSignal | undefined
}

export type PublicApiClientOptions = Pick<
  SocketSdkOptions,
  | 'authScheme'
  | 'authProvider'
  | 'baseUrl'
  | 'httpAgent'
  | 'httpsAgent'
  | 'hooks'
  | 'retries'
  | 'retryDelay'
  | 'signal'
  | 'timeout'
  | 'userAgent'
> & {
  apiToken?: string | undefined
}
