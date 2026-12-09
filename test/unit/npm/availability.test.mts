import { afterEach, describe, expect, it, vi } from 'vitest'

import { main, waitForNpmVersion } from '../../../scripts/npm/availability.mts'
import {
  chooseReleaseVersion,
  parseReleaseCommits,
} from '../../../scripts/npm/prepare-content.mts'

describe('npm version availability', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('checks for provenance on the published SDK version', async () => {
    const fetcher = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe(
          'https://registry.npmjs.org/@socketsecurity%2fsdk/4.3.1',
        )
        expect(init?.method).toBe('GET')
        return Response.json({
          dist: {
            attestations: {
              url: 'https://registry.npmjs.org/attestations',
              provenance: { predicateType: 'https://slsa.dev/provenance/v1' },
            },
          },
        })
      },
    )
    vi.stubGlobal('fetch', fetcher)

    await main(['4.3.1'])

    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('waits for provenance when the package is already visible', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ dist: {} }))
      .mockResolvedValueOnce(
        Response.json({
          dist: {
            attestations: {
              url: 'https://registry.npmjs.org/attestations',
              provenance: { predicateType: 'https://slsa.dev/provenance/v1' },
            },
          },
        }),
      )
    const wait = vi.fn(async () => {})
    await waitForNpmVersion('https://registry.npmjs.org/example/1.0.0', {
      fetcher,
      wait,
    })
    expect(wait).toHaveBeenCalledOnce()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('requires a maintainer to select the bump for breaking changes', () => {
    expect(() =>
      chooseReleaseVersion(
        ['4.3.0'],
        [{ sha: 'abc1234', subject: 'refactor(repo)!: require Node 24' }],
        [],
      ),
    ).toThrow('release-as')
  })

  it.each([
    { releaseAs: 'minor', version: '4.4.0' },
    { releaseAs: 'patch', version: '4.3.3' },
  ])(
    'uses an explicit $releaseAs bump for a breaking change',
    ({ releaseAs, version }) => {
      expect(
        chooseReleaseVersion(
          ['4.3.2'],
          [{ sha: 'abc1234', subject: 'refactor(repo)!: require Node 24' }],
          [],
          undefined,
          undefined,
          undefined,
          undefined,
          releaseAs,
        ),
      ).toBe(version)
    },
  )

  it.each([
    {
      name: 'an unsupported bump',
      releaseAs: 'prerelease',
      message: 'release-as must be major, minor, or patch.',
    },
    {
      name: 'a bump with a version hint',
      releaseAs: 'minor',
      hint: '4.4.0',
      message: 'release-as requires a stable release without a version hint.',
    },
    {
      name: 'a bump under the prerelease-only policy',
      releaseAs: 'patch',
      policy: {
        distTag: 'prerelease-4.4.0',
        identifier: 'rc',
        mode: 'prerelease-only' as const,
        versionHint: '4.4.0',
      },
      message: 'release-as requires a stable release without a version hint.',
    },
  ])('rejects $name', ({ hint, message, policy, releaseAs }) => {
    expect(() =>
      chooseReleaseVersion(
        ['4.3.2'],
        [],
        [],
        hint,
        undefined,
        policy,
        undefined,
        releaseAs,
      ),
    ).toThrow(message)
  })

  it('bumps a BREAKING CHANGE footer to the next major version', () => {
    const commits = parseReleaseCommits(
      'abc1234\0feat: change the client contract\0\nBREAKING CHANGE: remove the old option\0',
    )

    expect(commits).toMatchObject([
      {
        sha: 'abc1234',
        subject: 'feat: change the client contract',
        body: 'BREAKING CHANGE: remove the old option',
      },
    ])
    expect(() => chooseReleaseVersion(['4.3.0'], commits, [])).toThrow(
      'release-as',
    )
    expect(
      chooseReleaseVersion(
        ['4.3.0'],
        commits,
        [],
        undefined,
        undefined,
        undefined,
        undefined,
        'major',
      ),
    ).toBe('5.0.0')
  })
})
