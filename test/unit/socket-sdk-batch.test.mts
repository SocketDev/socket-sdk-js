/**
 * @file Tests for batch package fetch and streaming reachability operations.
 */
import nock from 'nock'
import { describe, expect, it, vi } from 'vitest'

import { SocketSdk } from '../../src/index.mts'
import { setupNockEnvironment } from '../utils/environment.mts'
import {
  FAST_TEST_CONFIG,
  NO_RETRY_CONFIG,
} from '../utils/fast-test-config.mts'

// The batch endpoint's mock fixtures carry reachability summaries the public
// CompactSocketArtifact type intentionally omits. This local shape models the
// exact fields these assertions read, so the casts stay typed without `any`.
interface ReachabilitySummary {
  directlyReachable?: boolean | undefined
  reachable?: boolean | undefined
  transitivelyReachable?: boolean | undefined
}
interface BatchArtifactWithReachability {
  alertKeysToReachabilitySummaries?:
    | Record<string, ReachabilitySummary>
    | undefined
  alertKeysToReachabilityTypes?: Record<string, string[]> | undefined
  name?: string | undefined
}

describe('SocketSdk - Batch Operations', () => {
  describe('Reachability', () => {
    setupNockEnvironment()

    it('should detect reachable packages in batch fetch', async () => {
      const mockResponse = {
        purl: 'pkg:npm/express@4.19.2',
        name: 'express',
        version: '4.19.2',
        type: 'npm',
        alertKeysToReachabilityTypes: {
          malware: ['direct'],
          criticalCVE: ['transitive'],
        },
        alertKeysToReachabilitySummaries: {
          malware: {
            reachable: true,
            directlyReachable: true,
            transitivelyReachable: false,
          },
          criticalCVE: {
            reachable: true,
            directlyReachable: false,
            transitivelyReachable: true,
          },
        },
        alerts: [
          {
            type: 'malware',
            severity: 'critical',
            key: 'malware',
            props: {},
          },
          {
            type: 'criticalCVE',
            severity: 'high',
            key: 'criticalCVE',
            props: {},
          },
        ],
      }

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, `${JSON.stringify(mockResponse)}\n`)

      const client = new SocketSdk('test-token', FAST_TEST_CONFIG)
      const res = await client.batchPackageFetch({
        components: [{ purl: 'pkg:npm/express@4.19.2' }],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toHaveLength(1)
        const artifact = (res.data as BatchArtifactWithReachability[])[0]!
        const summaries = artifact.alertKeysToReachabilitySummaries
        expect(summaries).toBeDefined()
        expect(summaries!['malware']!.reachable).toBe(true)
        expect(summaries!['malware']!.directlyReachable).toBe(true)
        expect(summaries!['criticalCVE']!.transitivelyReachable).toBe(true)
      }
    })

    it('should handle unreachable packages', async () => {
      const mockResponse = {
        purl: 'pkg:npm/lodash@4.17.21',
        name: 'lodash',
        version: '4.17.21',
        type: 'npm',
        alertKeysToReachabilityTypes: {},
        alertKeysToReachabilitySummaries: {},
        alerts: [
          {
            type: 'unpopularPackage',
            severity: 'low',
            key: 'unpopularPackage',
            props: {},
          },
        ],
      }

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, `${JSON.stringify(mockResponse)}\n`)

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.batchPackageFetch({
        components: [{ purl: 'pkg:npm/lodash@4.17.21' }],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        const artifact = (res.data as BatchArtifactWithReachability[])[0]!
        expect(artifact.alertKeysToReachabilitySummaries).toEqual({})
        expect(artifact.alertKeysToReachabilityTypes).toEqual({})
      }
    })

    it('should handle mixed reachability in batch requests', async () => {
      const responses = [
        {
          purl: 'pkg:npm/react@18.0.0',
          name: 'react',
          version: '18.0.0',
          type: 'npm',
          alertKeysToReachabilitySummaries: {
            cve: {
              reachable: true,
              directlyReachable: true,
              transitivelyReachable: false,
            },
          },
          alerts: [{ type: 'cve', severity: 'medium', key: 'cve' }],
        },
        {
          purl: 'pkg:npm/vue@3.0.0',
          name: 'vue',
          version: '3.0.0',
          type: 'npm',
          alertKeysToReachabilitySummaries: {},
          alerts: [],
        },
      ]

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, responses.map(r => JSON.stringify(r)).join('\n'))

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.batchPackageFetch({
        components: [
          { purl: 'pkg:npm/react@18.0.0' },
          { purl: 'pkg:npm/vue@3.0.0' },
        ],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toHaveLength(2)
        const data = res.data as BatchArtifactWithReachability[]
        expect(
          data[0]!.alertKeysToReachabilitySummaries!['cve']!.reachable,
        ).toBe(true)
        expect(data[1]!.alertKeysToReachabilitySummaries).toEqual({})
      }
    })

    it(
      'should handle network timeouts for reachability checks',
      { concurrent: false, timeout: 10_000 },
      async () => {
        // Use fake timers to avoid actual delay
        vi.useFakeTimers()

        nock('https://purl-api.socket.dev')
          .post('/batch')
          .delay(6000)
          .reply(200, {})

        const client = new SocketSdk('test-token', {
          ...FAST_TEST_CONFIG,
          timeout: 5000,
        })

        const promise = client.batchPackageFetch({
          components: [{ purl: 'pkg:npm/test@1.0.0' }],
        })

        // Advance timers to trigger timeout
        await vi.advanceTimersByTimeAsync(5001)

        await expect(promise).rejects.toThrow()

        vi.useRealTimers()
      },
    )

    it('should handle partial response data', async () => {
      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, '{"purl":"pkg:npm/test@1.0.0","na')

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.batchPackageFetch({
        components: [{ purl: 'pkg:npm/test@1.0.0' }],
      })

      expect(res.success).toBe(false)
    })

    it('should handle batch streaming with error responses', async () => {
      const errorResponse = {
        _type: 'purlError',
        value: {
          error: 'Package not found',
          inputPurl: 'pkg:npm/nonexistent@1.0.0',
        },
      }

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, `${JSON.stringify(errorResponse)}\n`)

      const client = new SocketSdk('test-token', FAST_TEST_CONFIG)

      // Use the streaming method directly
      const stream = client.batchPackageStream({
        components: [{ purl: 'pkg:npm/nonexistent@1.0.0' }],
      })

      const results = []
      for await (const item of stream) {
        results.push(item)
      }

      expect(results).toHaveLength(1)
      // The stream returns wrapped results, not raw error responses
      expect(results[0]).toBeDefined()
      if (results[0] && 'data' in results[0]) {
        expect(results[0].data).toEqual(errorResponse)
      }
    })

    it('should handle empty batch response', async () => {
      nock('https://purl-api.socket.dev').post('/batch').reply(200, '')

      const client = new SocketSdk('test-token', FAST_TEST_CONFIG)
      const res = await client.batchPackageFetch({
        components: [{ purl: 'pkg:npm/empty@1.0.0' }],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toEqual([])
      }
    })

    it('should handle newline-separated JSON responses', async () => {
      const responses = [
        {
          type: 'npm',
          inputPurl: 'pkg:npm/pkg1@1.0.0',
          name: 'pkg1',
          version: '1.0.0',
        },
        {
          type: 'npm',
          inputPurl: 'pkg:npm/pkg2@2.0.0',
          name: 'pkg2',
          version: '2.0.0',
        },
      ]

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, `${responses.map(r => JSON.stringify(r)).join('\n')}\n`)

      const client = new SocketSdk('test-token', FAST_TEST_CONFIG)
      const res = await client.batchPackageFetch({
        components: [
          { purl: 'pkg:npm/pkg1@1.0.0' },
          { purl: 'pkg:npm/pkg2@2.0.0' },
        ],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toHaveLength(2)
        expect((res.data as BatchArtifactWithReachability[])[0]!.name).toBe(
          'pkg1',
        )
        expect((res.data as BatchArtifactWithReachability[])[1]!.name).toBe(
          'pkg2',
        )
      }
    })

    it('should handle compact mode in batch fetch', async () => {
      const mockResponse = {
        purl: 'pkg:npm/express@4.19.2',
        name: 'express',
        version: '4.19.2',
        type: 'npm',
      }

      nock('https://purl-api.socket.dev')
        .post('/batch?compact=true')
        .reply(200, `${JSON.stringify(mockResponse)}\n`)

      const client = new SocketSdk('test-token', FAST_TEST_CONFIG)
      const res = await client.batchPackageFetch(
        {
          components: [{ purl: 'pkg:npm/express@4.19.2' }],
        },
        { compact: true },
      )

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toHaveLength(1)
        const artifact = (res.data as BatchArtifactWithReachability[])[0]!
        expect(artifact.name).toBe('express')
      }
    })

    it('should handle responses with empty lines', async () => {
      const responses = [
        {
          type: 'npm',
          inputPurl: 'pkg:npm/pkg1@1.0.0',
          name: 'pkg1',
          version: '1.0.0',
        },
        {
          type: 'npm',
          inputPurl: 'pkg:npm/pkg2@2.0.0',
          name: 'pkg2',
          version: '2.0.0',
        },
      ]

      // Response with empty lines between results
      const responseText =
        JSON.stringify(responses[0]) +
        '\n\n' +
        JSON.stringify(responses[1]) +
        '\n'

      nock('https://purl-api.socket.dev')
        .post('/batch')
        .reply(200, responseText)

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.batchPackageFetch({
        components: [
          { purl: 'pkg:npm/pkg1@1.0.0' },
          { purl: 'pkg:npm/pkg2@2.0.0' },
        ],
      })

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data).toHaveLength(2)
        expect((res.data as BatchArtifactWithReachability[])[0]!.name).toBe(
          'pkg1',
        )
        expect((res.data as BatchArtifactWithReachability[])[1]!.name).toBe(
          'pkg2',
        )
      }
    })
  })
})

describe('SocketSdk - batch package fetch from the main API', () => {
  setupNockEnvironment()

  const API = 'https://api.socket.dev'
  const components = [
    { purl: 'pkg:npm/express@4.19.2' },
    { purl: 'pkg:npm/lodash@4.17.21' },
  ]
  const express = { type: 'npm', name: 'express', version: '4.19.2' }
  const lodash = { type: 'npm', name: 'lodash', version: '4.17.21' }
  const summary = {
    _type: 'summary',
    value: {
      purl_input: 2,
      resolved: 2,
      errors: {
        package_not_found: 0,
        purl_ecosystem_not_enabled: 0,
        purl_malformed: 0,
      },
    },
  }
  // NDJSON with a blank line and a trailing newline.
  const ndjson = `${JSON.stringify(express)}\n\n${JSON.stringify(lodash)}\n${JSON.stringify(summary)}\n`

  function client(): SocketSdk {
    return new SocketSdk('test-token', {
      ...NO_RETRY_CONFIG,
      authScheme: 'bearer',
      baseUrl: `${API}/v0/`,
    })
  }

  it('posts to POST /v0/purl with poll and timeoutSec and returns every record', async () => {
    const scope = nock(API)
      .post('/v0/purl', { components })
      .query({ alerts: 'true', poll: 'true', timeoutSec: '20' })
      .matchHeader('authorization', 'Bearer test-token')
      .reply(200, ndjson)

    const res = await client().batchPackageFetchFromApi(
      { components },
      { alerts: true, poll: true, timeoutSec: 20 },
    )

    expect(scope.isDone()).toBe(true)
    expect(res).toEqual({
      success: true,
      status: 200,
      data: [express, lodash, summary],
    })
  })

  it('streams records from POST /v0/purl in chunks', async () => {
    const first = nock(API)
      .post('/v0/purl', { components: [components[0]] })
      .query({ poll: 'true', timeoutSec: '20' })
      .reply(200, `${JSON.stringify(express)}\n`)
    const second = nock(API)
      .post('/v0/purl', { components: [components[1]] })
      .query({ poll: 'true', timeoutSec: '20' })
      .reply(200, `${JSON.stringify(lodash)}\n`)

    const names: unknown[] = []
    for await (const result of client().batchPackageStreamFromApi(
      { components },
      { chunkSize: 1, queryParams: { poll: true, timeoutSec: 20 } },
    )) {
      expect(result.success).toBe(true)
      if (result.success) {
        names.push((result.data as { name?: string | undefined }).name)
      }
    }

    expect(first.isDone() && second.isDone()).toBe(true)
    expect(names.sort()).toEqual(['express', 'lodash'])
  })

  it('returns the API error for a 4xx like batchPackageFetch', async () => {
    nock(API)
      .post('/v0/purl')
      .reply(401, { error: { message: 'Invalid token' } })

    expect(
      await client().batchPackageFetchFromApi({ components }),
    ).toMatchObject({
      success: false,
      status: 401,
      error: expect.stringContaining('Invalid token'),
    })
  })

  it('throws on a 5xx like batchPackageFetch', async () => {
    nock(API).post('/v0/purl').reply(503, 'unavailable')

    await expect(
      client().batchPackageFetchFromApi({ components }),
    ).rejects.toThrow()
  })

  it('leaves batchPackageFetch on the PURL API host', async () => {
    const purlApi = nock('https://purl-api.socket.dev')
      .post('/batch')
      .reply(200, `${JSON.stringify(express)}\n`)
    // Net connect is disabled, so a request to the main API would fail here.

    const res = await new SocketSdk(
      'test-token',
      NO_RETRY_CONFIG,
    ).batchPackageFetch({ components: [components[0]!] })

    expect(res.success).toBe(true)
    expect(purlApi.isDone()).toBe(true)
  })
})
