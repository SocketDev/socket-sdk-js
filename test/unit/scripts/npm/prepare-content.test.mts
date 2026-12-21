import { describe, expect, it } from 'vitest'

import {
  changelogIntroduction,
  changelogSection,
  chooseReleaseVersion,
  formatReleaseFiles,
  insertChangelogSection,
  parseReleaseCommits,
  pinReadmeAssets,
  releasePullRequestBody,
} from '../../../../scripts/npm/prepare-content.mts'
import {
  coverageBadgeUrl,
  README_PATH,
} from '../../../../scripts/paths/readme.mts'

it('links the scoped package name and formats the release instructions as code', () => {
  expect(releasePullRequestBody('@socketsecurity/sdk', '4.4.0')).toBe(
    'Generated release preparation for [`@socketsecurity/sdk`](https://www.npmjs.com/package/@socketsecurity/sdk)`@4.4.0`.\n\n' +
      'Review and merge this PR. Then dispatch `publish-npm.yml` with `mode=publish` and `dry-run=false` to stage the release.',
  )
})

it('formats the generated files before the release commit', async () => {
  const commits = parseReleaseCommits(
    '0123456789\0feat: add request agents\0\0\nabcdef1234\0fix: retain Node 18 support\0\0',
  )
  const files = await formatReleaseFiles(
    new Map([
      [
        'CHANGELOG.md',
        changelogSection('4.4.0', commits, '2026-12-09').trimEnd(),
      ],
      [README_PATH, '# SDK'],
      ['package.json', '{"version":"4.4.0"}'],
    ]),
  )

  expect(files).toEqual([
    {
      path: 'CHANGELOG.md',
      contents:
        '## [4.4.0](https://github.com/SocketDev/socket-sdk-js/releases/tag/v4.4.0) - 2026-12-09\n\n' +
        '- fix: retain Node 18 support (abcdef1)\n' +
        '- feat: add request agents (0123456)\n',
    },
    { path: README_PATH, contents: '# SDK\n' },
    { path: 'package.json', contents: '{\n  "version": "4.4.0"\n}\n' },
  ])
})

it('deduplicates release notes and omits maintenance entries', () => {
  const commits = [
    { sha: 'bbbbbbb', subject: 'docs: explain setup (#11)' },
    { sha: 'ccccccc', subject: 'ci: scope workflow permissions (#12)' },
    { sha: 'ddddddd', subject: 'test: expand coverage (#13)' },
    { sha: 'eeeeeee', subject: 'fix(ci): pin workflow tools (#14)' },
    { sha: 'fffffff', subject: 'perf: speed up package lookup (#15)' },
    { sha: 'ab1234c', subject: 'revert: restore a tool option (#16)' },
    { sha: 'abcdef0', subject: 'perf(ci): speed up workflow lint (#17)' },
    { sha: 'abcdef1', subject: 'revert(workflows): restore the old job (#18)' },
    { sha: 'abcdef2', subject: 'revert: "ci: lock release tools" (#19)' },
    {
      sha: 'abcdef3',
      subject: 'revert: revert "perf(ci): cache workflow tools" (#20)',
    },
    { sha: '1111111', subject: 'fix(openapi): sync API contracts (#1)' },
    { sha: '2222222', subject: 'fix(openapi): sync API contracts (#2)' },
    { sha: '3333333', subject: 'chore: update dev dependencies (#3)' },
    {
      sha: '4444444',
      subject: 'feat(release): update README coverage badges (#4)',
    },
    {
      sha: '5555555',
      subject: 'refactor(repo)!: remove Wheelhouse integration (#5)',
    },
    {
      sha: '6666666',
      subject: 'fix(openapi): preserve declared SDK fields (#6)',
    },
    {
      sha: '7777777',
      subject: 'fix(openapi): preserve declared SDK fields (#7)',
    },
    {
      sha: '8888888',
      subject: 'feat(http): support custom Node request agents (#8)',
    },
    { sha: '9999999', subject: 'feat: update coverage badge (#9)' },
    { sha: 'aaaaaaa', subject: 'refactor(repo)!: require Node 24 (#10)' },
    { sha: '123abcd', subject: 'Update the quick start (#21)' },
    { sha: '234bcde', subject: '' },
  ]

  expect(
    changelogSection('4.4.0', commits, '2026-12-09')
      .split('\n')
      .filter(line => line.startsWith('-')),
  ).toEqual([
    '- fix(openapi): sync API contracts',
    '- fix(openapi): preserve declared SDK fields (#6) (6666666)',
    '- feat(http): support custom Node request agents (#8) (8888888)',
    '- perf: speed up package lookup (#15) (fffffff)',
    '- revert: restore a tool option (#16) (ab1234c)',
    '- docs: explain setup (#11) (bbbbbbb)',
    '- refactor(repo)!: require Node 24 (#10) (aaaaaaa)',
    '- chore: Update the quick start (#21) (123abcd)',
  ])
})

it('uses a conventional note when no user-facing commits qualify', () => {
  expect(
    changelogSection(
      '4.4.0',
      [{ sha: 'abcdef1', subject: 'fix(ci): pin a tool' }],
      '2026-12-09',
    ),
  ).toContain('\n\n- chore(release): prepare v4.4.0\n')
})

describe('release version selection', () => {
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

it('inserts the new release above older notes and preserves the introduction', () => {
  const introduction = '# Changelog\n\n'
  const previous = '## 4.3.0\n\n- Previous release.\n'
  const next = '## 4.4.0\n\n- New release.\n\n'

  expect(changelogIntroduction(introduction + previous)).toBe(introduction)
  expect(insertChangelogSection(introduction + previous, next)).toBe(
    introduction + next + previous,
  )
  expect(insertChangelogSection(introduction, next)).toBe(introduction + next)
})

it('pins the generated coverage badge and preserves its cache key', () => {
  const image = `${coverageBadgeUrl()}?v=abc`
  expect(pinReadmeAssets(image, '4.4.0')).toBe(
    `${coverageBadgeUrl('v4.4.0')}?v=abc`,
  )
})
