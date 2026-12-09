/**
 * @file Refresh the README badge from the Vitest coverage summary.
 */
import { promises as fs } from 'node:fs'
import { isMainModule, runMain } from './cli.mts'

type Summary = Record<
  'branches' | 'functions' | 'lines' | 'statements',
  { pct: number }
>

export function updateCoverageBadge(readme: string, total: Summary): string {
  const values = [
    total.lines.pct,
    total.branches.pct,
    total.functions.pct,
    total.statements.pct,
  ]
  if (
    !values.every(value => Number.isFinite(value) && value >= 0 && value <= 100)
  ) {
    throw new Error('Expected coverage percentages between 0 and 100.')
  }
  const percentage = Math.floor(Math.min(...values))
  const color =
    percentage >= 90 ? 'brightgreen' : percentage >= 80 ? 'yellow' : 'red'
  const marker =
    /(<!-- coverage-badge:start -->)[\s\S]*?(<!-- coverage-badge:end -->)/u
  if (!marker.test(readme))
    throw new Error('README coverage badge markers are missing.')
  return readme.replace(
    marker,
    `$1[![Coverage](https://img.shields.io/badge/coverage-${percentage}%25-${color})](https://github.com/SocketDev/socket-sdk-js/actions)$2`,
  )
}

if (isMainModule(import.meta.url)) {
  runMain(
    async () => {
      const summary = JSON.parse(
        await fs.readFile('coverage/coverage-summary.json', 'utf8'),
      ) as { total: Summary }
      const readme = await fs.readFile('README.md', 'utf8')
      await fs.writeFile(
        'README.md',
        updateCoverageBadge(readme, summary.total),
      )
    },
    {
      describe: 'Refresh the README coverage badge.',
      help: 'Usage: pnpm run cover && pnpm run coverage:badge',
    },
  )
}
