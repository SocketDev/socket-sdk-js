import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import {
  main,
  renderBadge,
  textWidth,
  updateCoverageBadge,
} from '../../../scripts/coverage-badge.mts'
import { pinReadmeAssets } from '../../../scripts/npm/prepare-content.mts'
import {
  coverageBadgeUrl,
  resolveReadmePaths,
} from '../../../scripts/paths/readme.mts'

const readme =
  'before <!-- coverage-badge:start -->old<!-- coverage-badge:end --> after'
const total = {
  lines: { pct: 100 },
  branches: { pct: 99.77 },
  functions: { pct: 100 },
  statements: { pct: 100 },
}

it('rounds down the lowest coverage metric and preserves surrounding text', () => {
  const updated = updateCoverageBadge(readme, total)
  expect(updated.svg).toContain('>99%</text>')
  const revision = createHash('sha256')
    .update(updated.svg)
    .digest('hex')
    .slice(0, 12)
  const src = `${coverageBadgeUrl()}?v=${revision}`
  expect(updated.readme).toBe(
    readme.replace(
      'old',
      `<picture><img src="${src}" height="20" alt="Coverage" /></picture>`,
    ),
  )
  expect(pinReadmeAssets(updated.readme, '4.4.0')).toContain(
    `${coverageBadgeUrl('v4.4.0')}?v=${revision}`,
  )
  expect(updateCoverageBadge(updated.readme, total)).toEqual(updated)
})

it('rejects missing markers and invalid coverage', () => {
  expect(() => updateCoverageBadge('', total)).toThrow('markers')
  expect(() =>
    updateCoverageBadge(readme, { ...total, lines: { pct: NaN } }),
  ).toThrow('percentages')
})

it('uses odd text widths to align the badge labels', () => {
  expect(textWidth('Coverage')).toBe(53)
  expect(textWidth('99%')).toBe(25)
  expect(textWidth('100%')).toBe(33)
})

it.each([
  [100, '#48bb78'],
  [80, '#48bb78'],
  [79, '#ed8936'],
  [60, '#ed8936'],
  [59, '#f56565'],
  [0, '#f56565'],
])('renders %i percent in the expected color', (percentage, color) => {
  const svg = renderBadge(percentage)
  expect(svg).toContain(`>${percentage}%</text>`)
  expect(svg).toContain(`fill="${color}"`)
})

it('renders a gray n/a badge when coverage is unavailable', () => {
  const svg = renderBadge()
  expect(svg).toContain('>n/a</text>')
  expect(svg).toContain('fill="#9f9f9f"')
})

it('writes the badge SVG and its matching README link', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sdk-coverage-badge-'))
  try {
    const paths = resolveReadmePaths(root)
    await fs.mkdir(path.dirname(paths.badge), { recursive: true })
    await fs.mkdir(path.dirname(paths.coverageSummary))
    const writes = await Promise.allSettled([
      fs.writeFile(paths.coverageSummary, JSON.stringify({ total })),
      fs.writeFile(paths.readme, readme),
    ])
    const failedWrite = writes.find(write => write.status === 'rejected')
    if (failedWrite) {
      throw failedWrite.reason
    }

    await main(root)

    const expected = updateCoverageBadge(readme, total)
    expect(await fs.readFile(paths.badge, 'utf8')).toBe(expected.svg)
    expect(await fs.readFile(paths.readme, 'utf8')).toBe(expected.readme)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})
