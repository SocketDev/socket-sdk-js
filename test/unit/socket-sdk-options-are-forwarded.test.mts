/**
 * @file Ensures the old, unused agent property remains absent from SDK options.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import type { SocketSdkOptions } from '../../src/index.mts'

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
)

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8')
}

describe('SocketSdkOptions carries no dead transport option', () => {
  it('does not declare an agent option', () => {
    const types = readRepoFile('src/types/core.mts')
    const optionsBlock = types.slice(
      types.indexOf('export interface SocketSdkOptions {'),
    )

    expect(optionsBlock).not.toMatch(/^\s{2}agent\?:/m)
  })

  it('rejects an agent option at the type level', () => {
    const options: SocketSdkOptions = {
      // @ts-expect-error - `agent` is not a SocketSdkOptions field.
      agent: undefined,
    }

    expect(options).toBeDefined()
  })
})
