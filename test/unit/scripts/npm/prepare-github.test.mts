import { expect, it } from 'vitest'
import { isGeneratedPullRequest } from '../../../../scripts/npm/prepare-github.mts'

it('allows a release title to explain the change while checking version and app ownership', () => {
  const branch = 'release/prepare-v5.0.0'
  const repo = 'SocketDev/socket-sdk-js'
  const pr = {
    title: 'chore(release): prepare v5.0.0 — require Node.js 24',
    headRefName: branch,
    baseRefName: 'main',
    headRepository: { nameWithOwner: repo },
    author: { is_bot: true, login: 'app/release-pr' },
    state: 'OPEN',
    url: '',
  }
  expect(isGeneratedPullRequest(pr, branch, 'main', repo, 'release-pr')).toBe(
    true,
  )
  expect(
    isGeneratedPullRequest(
      { ...pr, title: 'chore(release): prepare v5.0.01' },
      branch,
      'main',
      repo,
      'release-pr',
    ),
  ).toBe(false)
  expect(isGeneratedPullRequest(pr, branch, 'main', repo, 'other')).toBe(false)
})
