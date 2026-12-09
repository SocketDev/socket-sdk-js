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
