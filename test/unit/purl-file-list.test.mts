/**
 * @file Package file listing by PURL and artifact alert filters.
 */
import nock from 'nock'
import { describe, expect, expectTypeOf, it } from 'vitest'

import { SocketSdk } from '../../src/index.mts'
import { setupNockEnvironment } from '../utils/environment.mts'

import type {
  AlertsListOptions,
  PurlFileListData,
  PurlFileListEntry,
  PurlFileListOptions,
  SocketSdkGenericResult,
} from '../../src/index.mts'

const client = new SocketSdk('test-token', {
  baseUrl: 'https://api.socket.dev/v0/',
  retries: 0,
})

describe('getPurlFileList', () => {
  setupNockEnvironment()

  it('encodes the whole PURL into one path segment and returns the listing', async () => {
    const purl = 'pkg:npm/@scope/pkg@1.0.0?arch=x64#sub/path'
    const data = {
      files: [
        { path: 'package/', type: 'dir' },
        {
          path: 'package/index.js',
          type: 'file',
          size: 12,
          hash: 'abc123',
        },
      ],
    } satisfies PurlFileListData
    nock('https://api.socket.dev')
      .get(`/v0/purl/file-list/${encodeURIComponent(purl)}`)
      .matchHeader('authorization', /^Basic /)
      .reply(200, data)

    expect(await client.getPurlFileList(purl)).toEqual({
      success: true,
      status: 200,
      data,
    })
  })

  it('returns the API error for an unknown PURL', async () => {
    nock('https://api.socket.dev')
      .get('/v0/purl/file-list/pkg%3Anpm%2Fmissing%401.0.0')
      .reply(404, { error: { message: 'PURL not found' } })

    expect(await client.getPurlFileList('pkg:npm/missing@1.0.0')).toMatchObject(
      {
        success: false,
        status: 404,
        error: expect.stringContaining('PURL not found'),
      },
    )
  })
})

describe('getPurlFileList response size limit', () => {
  setupNockEnvironment()

  const purl = 'pkg:npm/fixture@1.0.0'
  const path = `/v0/purl/file-list/${encodeURIComponent(purl)}`
  // About 14 MB: 70,000 file entries, over the 10 MiB default.
  const files = Array.from({ length: 70_000 }, (_, index) => ({
    path: `files/${String(index).padStart(6, '0')}-${'a'.repeat(130)}.txt`,
    type: 'file' as const,
    size: 8,
    hash: 'Qexample',
  }))

  // The size error arrives as the cause of the SDK's API error.
  async function sizeLimitMessage(promise: Promise<unknown>): Promise<string> {
    const messages: string[] = []
    let error: unknown = await promise.then(
      () => undefined,
      (e: unknown) => e,
    )
    while (error instanceof Error) {
      messages.push(error.message)
      error = error.cause
    }
    return messages.join(' <- ')
  }

  it('rejects a listing over 10 MiB by default', async () => {
    nock('https://api.socket.dev').get(path).reply(200, { files })

    expect(await sizeLimitMessage(client.getPurlFileList(purl))).toMatch(
      /maximum size limit \(10485760 bytes\)/,
    )
  })

  it('returns every entry when maxResponseSize allows the listing', async () => {
    nock('https://api.socket.dev').get(path).reply(200, { files })

    const result = await client.getPurlFileList(purl, {
      maxResponseSize: 32 * 1024 * 1024,
    })

    expect(result.success).toBe(true)
    expect(result.success && result.data.files).toHaveLength(files.length)
  })

  it('still enforces a lowered maxResponseSize', async () => {
    nock('https://api.socket.dev')
      .get(path)
      .reply(200, { files: files.slice(0, 10) })

    expect(
      await sizeLimitMessage(
        client.getPurlFileList(purl, { maxResponseSize: 100 }),
      ),
    ).toMatch(/maximum size limit \(100 bytes\)/)
  })

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects maxResponseSize %s without sending a request',
    async maxResponseSize => {
      await expect(
        client.getPurlFileList(purl, { maxResponseSize }),
      ).rejects.toThrow(TypeError)
    },
  )
})

describe('getOrgAlertsList artifact filters', () => {
  setupNockEnvironment()

  it('sends artifact filters with values and omits undefined filters', async () => {
    nock('https://api.socket.dev')
      .get('/v0/orgs/example-org/alerts')
      .query({
        'filters.artifactType': 'npm',
        'filters.artifactName': 'lodash',
        'filters.artifactName.notIn': 'left-pad',
      })
      .reply(200, { items: [], endCursor: null })

    expect(
      await client.getOrgAlertsList('example-org', {
        'filters.artifactType': 'npm',
        'filters.artifactType.notIn': undefined,
        'filters.artifactName': 'lodash',
        'filters.artifactName.notIn': 'left-pad',
      }),
    ).toMatchObject({ success: true, data: { items: [] } })
  })
})

describe('public types', () => {
  it('narrows file entries to a size and hash, and dir entries to neither', () => {
    function check(entry: PurlFileListEntry) {
      if (entry.type === 'file') {
        expectTypeOf(entry.size).toEqualTypeOf<number>()
        expectTypeOf(entry.hash).toEqualTypeOf<string>()
      } else {
        expectTypeOf(entry.size).toEqualTypeOf<undefined>()
        expectTypeOf(entry.hash).toEqualTypeOf<undefined>()
      }
    }
    check({ path: 'package/', type: 'dir' })
    check({ path: 'package/a.js', type: 'file', size: 1, hash: 'h' })
    // @ts-expect-error a file must carry its size and hash
    check({ path: 'package/a.js', type: 'file' })
    // @ts-expect-error a directory has no size
    check({ path: 'package/', type: 'dir', size: 0 })
  })

  it('returns the file listing type from getPurlFileList', () => {
    expectTypeOf<ReturnType<SocketSdk['getPurlFileList']>>().toEqualTypeOf<
      Promise<SocketSdkGenericResult<PurlFileListData>>
    >()
    expectTypeOf<Parameters<SocketSdk['getPurlFileList']>[1]>().toEqualTypeOf<
      PurlFileListOptions | undefined
    >()
  })

  it('accepts artifact alert filters and rejects unknown filter keys', () => {
    expectTypeOf<AlertsListOptions['filters.artifactType']>().toEqualTypeOf<
      string | undefined
    >()
    expectTypeOf<AlertsListOptions['filters.artifactName']>().toEqualTypeOf<
      string | undefined
    >()
    expectTypeOf<Parameters<SocketSdk['getOrgAlertsList']>[1]>().toEqualTypeOf<
      AlertsListOptions | undefined
    >()
    // @ts-expect-error misspelled filters are not part of the spec
    const typo: AlertsListOptions = { 'filters.artifactTypo': 'npm' }
    expect(typo).toBeDefined()
  })
})
