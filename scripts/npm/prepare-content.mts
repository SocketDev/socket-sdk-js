import { readFileSync } from 'node:fs'

import { README_ASSET_URL_PATTERN, readmeAssetsUrl } from '../paths/readme.mts'
import { matchesReleasePolicy } from './release-policy.mts'
import type { ReleasePolicy } from './release-policy.mts'
import type { FormatConfig } from 'oxfmt'

export type ReleaseCommit = { sha: string; subject: string; body?: string }

export function releasePullRequestBody(name: string, version: string): string {
  return [
    `Generated release preparation for [\`${name}\`](https://www.npmjs.com/package/${name})\`@${version}\`.`,
    'Review and merge this PR. Then dispatch `publish-npm.yml` with `mode=publish` and `dry-run=false` to stage the release.',
  ].join('\n\n')
}

export async function formatReleaseFiles(files: ReadonlyMap<string, string>) {
  const { format } = await import('oxfmt')
  const config = JSON.parse(
    readFileSync('.config/oxfmtrc.json', 'utf8'),
  ) as FormatConfig
  return await Promise.all(
    [...files].map(async ([path, contents]) => {
      const result = await format(path, contents, config)
      if (result.errors.length > 0) {
        const diagnostics = result.errors.map(error => error.message).join('\n')
        throw new Error(
          `Could not format ${path} for release preparation:\n${diagnostics}`,
        )
      }
      return { path, contents: result.code }
    }),
  )
}

export function parseReleaseCommits(raw: string): ReleaseCommit[] {
  const fields = raw.split('\0')
  const commits: ReleaseCommit[] = []
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const sha = fields[index]?.trim()
    const subject = fields[index + 1]
    const body = fields[index + 2]
    if (!sha || subject === undefined || body === undefined) {
      throw new Error('Invalid git log release commit record.')
    }
    commits.push({ sha, subject, body: body.trim() })
  }
  if (fields.length % 3 !== 1 || fields.at(-1) !== '') {
    throw new Error('Invalid git log release commit records.')
  }
  return commits
}

export function stableVersions(versions: Record<string, unknown>): string[] {
  return Object.keys(versions).filter(version =>
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u.test(version),
  )
}

export function compareVersions(a: string, b: string): number {
  const aa = a.split('.').map(Number),
    bb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i]! - bb[i]!
  return 0
}

export function latestPublishedBaseline(
  versions: Record<string, unknown>,
  policy: ReleasePolicy,
): string | undefined {
  const candidates = Object.keys(versions).filter(version =>
    matchesReleasePolicy(version, policy),
  )
  if (policy.mode === 'prerelease-only') {
    const prefix = `${policy.versionHint}-${policy.identifier}.`
    return (
      candidates
        .toSorted(
          (left, right) =>
            Number(left.slice(prefix.length)) -
            Number(right.slice(prefix.length)),
        )
        .at(-1) ?? stableVersions(versions).toSorted(compareVersions).at(-1)
    )
  }
  return candidates.toSorted(compareVersions).at(-1)
}

export function chooseReleaseVersion(
  published: string[],
  commits: ReleaseCommit[],
  reserved: string[],
  hint?: string,
  floor?: string,
  policy: ReleasePolicy = { mode: 'stable-from-hint', distTag: 'latest' },
  allPublished: string[] = published,
  releaseAs?: string,
): string {
  if (releaseAs && !['major', 'minor', 'patch'].includes(releaseAs))
    throw new Error('release-as must be major, minor, or patch.')
  if (releaseAs && (hint || policy.mode === 'prerelease-only'))
    throw new Error(
      'release-as requires a stable release without a version hint.',
    )
  if (policy.mode === 'prerelease-only') {
    const prefix = `${policy.versionHint}-${policy.identifier}.`
    const occupied = new Set([...allPublished, ...reserved])
    let highestSequence = -1
    if (floor?.startsWith(prefix)) {
      const sequence = floor.slice(prefix.length)
      if (/^(?:0|[1-9]\d*)$/u.test(sequence)) highestSequence = Number(sequence)
    }
    for (const version of occupied) {
      if (!version.startsWith(prefix)) continue
      const sequence = version.slice(prefix.length)
      if (!/^(?:0|[1-9]\d*)$/u.test(sequence)) continue
      highestSequence = Math.max(highestSequence, Number(sequence))
    }
    let candidate = `${prefix}${highestSequence + 1}`
    while (occupied.has(candidate)) {
      highestSequence += 1
      candidate = `${prefix}${highestSequence + 1}`
    }
    return candidate
  }
  const highest = [
    published.toSorted(compareVersions).at(-1) ?? '0.0.0',
    floor ?? '0.0.0',
  ]
    .toSorted(compareVersions)
    .at(-1)!
  const meaningful = commits.filter(
    commit =>
      !/^chore\(release\): prepare v\d+\.\d+\.\d+/u.test(commit.subject),
  )
  let candidate: string
  if (hint && /^v?\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(hint))
    candidate = hint.replace(/^v/u, '').replace(/-[\w.-]+$/u, '')
  else {
    const [major = 0, minor = 0, patch = 0] = highest.split('.').map(Number)
    const breaking = meaningful.some(
      commit =>
        /^[a-z]+(?:\([^)]*\))?!:/u.test(commit.subject) ||
        /^[ \t]*BREAKING[ -]CHANGE:/mu.test(commit.body ?? ''),
    )
    const patchOnly =
      meaningful.length > 0 &&
      meaningful.every(commit => /^fix(?:\([^)]*\))?:/u.test(commit.subject))
    if (breaking && !releaseAs)
      throw new Error(
        'Breaking changes require an explicit release-as selection.',
      )
    candidate =
      releaseAs === 'major'
        ? `${major + 1}.0.0`
        : releaseAs === 'patch' || (!releaseAs && patchOnly)
          ? `${major}.${minor}.${patch + 1}`
          : `${major}.${minor + 1}.0`
  }
  if (compareVersions(candidate, highest) <= 0)
    throw new Error(
      `Release version ${candidate} does not exceed the highest published version ${highest}.`,
    )
  const occupied = new Set([...published, ...reserved])
  while (occupied.has(candidate)) {
    const [major = 0, minor = 0, patch = 0] = candidate.split('.').map(Number)
    candidate = `${major}.${minor}.${patch + 1}`
  }
  return candidate
}

const RELEASE_NOTE_TYPES = ['fix', 'feat', 'perf', 'revert', 'docs']

export function changelogSection(
  version: string,
  commits: ReleaseCommit[],
  date = new Date().toISOString().slice(0, 10),
): string {
  const rows = new Map<string, { rank: number; text: string }>()
  for (const { body, sha, subject } of commits) {
    const summary = subject.replace(/ \(#\d+\)$/u, '').trim()
    if (!summary) {
      continue
    }
    const header =
      /^(?<type>[a-z]+)(?:\((?<scope>[^()]+)\))?(?<breaking>!)?: (?<description>\S.*)$/u.exec(
        summary,
      )?.groups
    const type = header?.['type']
    const scope = header?.['scope']?.trim() ?? ''
    const description = header?.['description'] ?? ''
    if (
      type === 'ci' ||
      /^(?:ci|github-actions|workflows?)$/iu.test(scope) ||
      (type === 'revert' &&
        /^(?:revert\s+)?["\x27]?(?:ci(?:\([^)]*\))?|[a-z]+\((?:ci|github-actions|workflows?)\))!?\s*:/iu.test(
          description,
        ))
    ) {
      continue
    }
    const rank = type === undefined ? -1 : RELEASE_NOTE_TYPES.indexOf(type)
    const breaking =
      header?.['breaking'] || /^[ \t]*BREAKING[ -]CHANGE:/mu.test(body ?? '')
    if (rank === -1 && header && !breaking) {
      continue
    }
    const noteRank = rank === -1 ? RELEASE_NOTE_TYPES.length : rank
    if (
      /^chore(?:\([^)]*\))?!?:/u.test(summary) ||
      /^[a-z]+\((?:release|wheelhouse)\)!?:/u.test(summary) ||
      /^refactor\(repo\)!?: (?:flatten SDK tooling directories|remove Wheelhouse integration)$/iu.test(
        summary,
      ) ||
      /^[a-z]+(?:\([^)]*\))?!?: (?:add|fix|refresh|remove|update) (?:the )?(?:README )?(?:coverage badges?|badge coverage)$/iu.test(
        summary,
      ) ||
      /^fix\(openapi\): (?:stabilize generated contract formatting|publish GitHub-verified sync commits)$/u.test(
        summary,
      )
    ) {
      continue
    }
    if (
      /^fix\(openapi\): (?:sync|update|refresh) API contracts$/iu.test(summary)
    ) {
      rows.set('api-contract-sync', {
        rank: noteRank,
        text: '- fix(openapi): sync API contracts',
      })
    } else if (!rows.has(summary)) {
      const headline = header ? subject : `chore: ${subject}`
      rows.set(summary, {
        rank: noteRank,
        text: `- ${headline} (${sha.slice(0, 7)})`,
      })
    }
  }
  const bullets =
    [...rows.values()]
      .sort((left, right) => left.rank - right.rank)
      .map(row => row.text)
      .join('\n') || `- chore(release): prepare v${version}`
  return `## [${version}](https://github.com/SocketDev/socket-sdk-js/releases/tag/v${version}) - ${date}\n\n${bullets}\n\n`
}

export function insertChangelogSection(
  changelog: string,
  section: string,
): string {
  const first = /^## /mu.exec(changelog)?.index
  return first === undefined
    ? `${changelog.trimEnd()}\n\n${section}`
    : `${changelog.slice(0, first)}${section}${changelog.slice(first)}`
}

export function changelogIntroduction(changelog: string): string {
  const first = /^## /mu.exec(changelog)?.index
  return first === undefined ? changelog : changelog.slice(0, first)
}

export function pinReadmeAssets(readme: string, version: string): string {
  return readme.replace(
    README_ASSET_URL_PATTERN,
    readmeAssetsUrl(`v${version}`),
  )
}
