/**
 * @file Package file listing by PURL and artifact alert filters.
 */
import nock from 'nock'
import { describe, expect, it } from 'vitest'

import { SocketSdk } from '../../src/index.mts'
import { setupNockEnvironment } from '../utils/environment.mts'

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
    }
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

describe('getOrgAlertsList artifact filters', () => {
  setupNockEnvironment()

  it('sends artifactType and artifactName filters as query parameters', async () => {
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
