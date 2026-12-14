import { expect, it } from 'vitest'
import { createSdkApiContext } from '../../src/api-client.mts'
import { getOrgPurlVersions } from '../../src/purl-versions-v1.mts'

it('requires an explicit v1 endpoint for custom API bases', () => {
  const context = createSdkApiContext({ baseUrl: 'https://api.test/custom/' })
  expect(() => getOrgPurlVersions(context, 'org', 'pkg:npm/example')).toThrow(
    'Missing v1 API URL',
  )
})
