import { expect, it } from 'vitest'
import { updateCoverageBadge } from '../../../scripts/coverage-badge.mts'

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
  expect(updated).toBe(
    readme.replace(
      'old',
      '[![Coverage](https://img.shields.io/badge/coverage-99%25-brightgreen)](https://github.com/SocketDev/socket-sdk-js/actions)',
    ),
  )
  expect(updateCoverageBadge(updated, total)).toBe(updated)
})

it('rejects missing markers and invalid coverage', () => {
  expect(() => updateCoverageBadge('', total)).toThrow('markers')
  expect(() =>
    updateCoverageBadge(readme, { ...total, lines: { pct: NaN } }),
  ).toThrow('percentages')
})
