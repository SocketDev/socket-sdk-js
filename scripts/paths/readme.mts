/**
 * @file Canonical README, coverage, and asset paths for SDK tooling.
 */

import path from 'node:path'

const ASSETS_PATH = 'assets'
const COVERAGE_BADGE_PATH = path.posix.join(ASSETS_PATH, 'coverage.svg')
const COVERAGE_SUMMARY_PATH = path.posix.join(
  'coverage',
  'coverage-summary.json',
)
const RAW_REPO_URL = 'https://raw.githubusercontent.com/SocketDev/socket-sdk-js'

export const README_PATH = 'README.md'

function rawRepoUrl(ref: string, relativePath: string): string {
  return `${RAW_REPO_URL}/${ref}/${relativePath}`
}

export function coverageBadgeUrl(ref = 'HEAD'): string {
  return rawRepoUrl(ref, COVERAGE_BADGE_PATH)
}

export function readmeAssetsUrl(ref: string): string {
  return rawRepoUrl(ref, ASSETS_PATH) + '/'
}

export const README_ASSET_URL_PATTERN = new RegExp(
  `${RegExp.escape(RAW_REPO_URL)}/(?:HEAD|main|v[^/]+)/${RegExp.escape(ASSETS_PATH)}/`,
  'gu',
)

export function resolveReadmePaths(root: string) {
  return {
    badge: path.join(root, COVERAGE_BADGE_PATH),
    coverageSummary: path.join(root, COVERAGE_SUMMARY_PATH),
    readme: path.join(root, README_PATH),
  }
}
