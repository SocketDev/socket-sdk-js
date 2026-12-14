/**
 * @file Refresh the README badge from the Vitest coverage summary.
 */
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { isMainModule, runMain } from './cli.mts'
import { coverageBadgeUrl, resolveReadmePaths } from './paths/readme.mts'

type Summary = Record<
  'branches' | 'functions' | 'lines' | 'statements',
  { pct: number }
>

export function textWidth(text: string): number {
  let w = 0
  for (let i = 0, { length } = text; i < length; i += 1) {
    const c = text[i]!
    if (c >= '0' && c <= '9') {
      w += 7
    } else if (c === '%') {
      w += 11
    } else if (c === '/') {
      w += 5
    } else {
      w += 6.5
    }
  }
  // Socket badges use odd text widths to align letters to the pixel grid.
  const width = Math.round(w)
  return width % 2 === 0 ? width + 1 : width
}

const LABEL = 'Coverage'
// 10px of horizontal padding per segment (5px each side).
const PAD = 10

// Match the two-segment SVG used by the shared Socket badge renderer.
export function renderBadge(percentage?: number): string {
  if (
    percentage !== undefined &&
    (!Number.isFinite(percentage) || percentage < 0 || percentage > 100)
  ) {
    throw new RangeError('Coverage percentage must be between 0 and 100')
  }
  const value = percentage
  const text = value === undefined ? 'n/a' : `${value}%`
  const color =
    value === undefined
      ? '#9f9f9f'
      : value >= 80
        ? '#48bb78'
        : value >= 60
          ? '#ed8936'
          : '#f56565'
  const badgeLabel = LABEL
  const lw = textWidth(badgeLabel) + PAD
  const vw = textWidth(text) + PAD
  const w = lw + vw
  const lcx = lw * 5 + 10
  const vcx = (lw + vw / 2) * 10 - 10
  const ltl = (lw - PAD) * 10
  const vtl = (vw - PAD) * 10
  const label = `${badgeLabel}: ${text}`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${label}">` +
    `<title>${label}</title>` +
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
    `<clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g>` +
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="110">` +
    `<text aria-hidden="true" x="${lcx}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${ltl}">${badgeLabel}</text>` +
    `<text x="${lcx}" y="140" transform="scale(.1)" textLength="${ltl}">${badgeLabel}</text>` +
    `<text aria-hidden="true" x="${vcx}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${vtl}">${text}</text>` +
    `<text x="${vcx}" y="140" transform="scale(.1)" textLength="${vtl}">${text}</text>` +
    `</g></svg>\n`
  )
}

export function updateCoverageBadge(readme: string, total: Summary) {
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
  const marker =
    /(<!-- coverage-badge:start -->)[\s\S]*?(<!-- coverage-badge:end -->)/u
  if (!marker.test(readme))
    throw new Error('README coverage badge markers are missing.')
  const svg = renderBadge(percentage)
  const revision = createHash('sha256').update(svg).digest('hex').slice(0, 12)
  const src = `${coverageBadgeUrl()}?v=${revision}`
  const badge = `<picture><img src="${src}" height="20" alt="Coverage" /></picture>`
  return { svg, readme: readme.replace(marker, `$1${badge}$2`) }
}

export async function main(root = process.cwd()): Promise<void> {
  const paths = resolveReadmePaths(root)
  const [coverage, readme] = await Promise.all([
    fs.readFile(paths.coverageSummary, 'utf8'),
    fs.readFile(paths.readme, 'utf8'),
  ])
  const summary = JSON.parse(coverage) as { total: Summary }
  const updated = updateCoverageBadge(readme, summary.total)
  // Wait for both writes before reporting an error to the caller.
  const writes = await Promise.allSettled([
    fs.writeFile(paths.badge, updated.svg),
    fs.writeFile(paths.readme, updated.readme),
  ])
  const failedWrite = writes.find(write => write.status === 'rejected')
  if (failedWrite) {
    throw failedWrite.reason
  }
}

if (isMainModule(import.meta.url)) {
  runMain(main, {
    describe: 'Refresh the README coverage badge.',
    help: 'Usage: pnpm run cover && pnpm run coverage:badge',
  })
}
