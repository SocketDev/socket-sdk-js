/**
 * @file Verify the SDK's Oxlint rule for redundant split regex flags.
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const oxlint = path.join(
  path.dirname(require.resolve('oxlint/package.json')),
  'bin',
  'oxlint',
)
const config = fileURLToPath(
  new URL('../../../.config/oxlintrc.json', import.meta.url),
)

it('fixes only string split calls and preserves meaningful flags', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sdk-regexp-lint-'))
  try {
    const fixture = path.join(directory, 'separators.mjs')
    const source = String.raw`const text = 'K😀'
const tokenizer = { split(re) { return re.flags } }
export class Tokenizer {
  #split(re) { return re.flags }
  read() { return this.#split(/,/gu) }
}
export function separators(value) {
  return [
    text.split(/[ ,]+/gmsuy),
    'a'.split(/\r?\n/u),
    text.split(/./gsu),
    text.split(/k/iu),
    text.split(/(?:)/u),
    text.split(/\p{White_Space}+/u),
    text.split(/[^a]+/u),
    text.replace(/[ ,]+/gu, ' '),
    tokenizer.split(/,/gu),
    ({ split: re => re.flags }).split(/,/gu),
    value.split(/,/gu),
  ]
}
`
    writeFileSync(fixture, source)
    const lint = (...args: string[]) =>
      spawnSync(
        process.execPath,
        [oxlint, '--config', config, '--format', 'json', fixture, ...args],
        { encoding: 'utf8' },
      )

    const before = lint()
    expect(before.status, before.stderr || before.stdout).toBe(1)
    expect(JSON.parse(before.stdout).diagnostics).toHaveLength(3)

    const fixed = lint('--fix')
    expect(fixed.status, fixed.stderr || fixed.stdout).toBe(0)
    expect(readFileSync(fixture, 'utf8')).toBe(
      source
        .replace('/[ ,]+/gmsuy', '/[ ,]+/')
        .replace('/\\r?\\n/u', '/\\r?\\n/')
        .replace('/./gsu', '/./su'),
    )
  } finally {
    rmSync(directory, { force: true, recursive: true })
  }
})
