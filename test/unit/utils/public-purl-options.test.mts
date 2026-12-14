import { expect, it } from 'vitest'
import {
  assertPublicPurlOrganization,
  assertPublicPurlQueryValue,
  validatePublicPurlQuery,
} from '../../../src/utils/public-purl-options.mts'

it('rejects invalid slugs with authenticated organization requests', () => {
  expect(() =>
    assertPublicPurlOrganization('invalid/slug', { authenticated: true }),
  ).toThrow('Invalid orgSlug')
})

it('validates response modes and permits omitted query values', () => {
  expect(
    validatePublicPurlQuery({ mode: 'compact', alerts: undefined }),
  ).toEqual({ mode: 'compact', alerts: undefined })
  expect(() => assertPublicPurlQueryValue('mode', 'other', {})).toThrow(
    'Invalid mode',
  )
})
