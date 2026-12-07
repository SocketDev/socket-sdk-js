import process from 'node:process'

import { spawn } from '../../scripts/utils/child.mts'
import { describe, expect, it } from 'vitest'

describe('API documentation generation', () => {
  it('keeps the checked-in reference current', async () => {
    const result = spawn(
      process.execPath,
      ['scripts/gen-api-docs.mts', '--check'],
      { cwd: process.cwd() },
    )

    await expect(result).resolves.toMatchObject({ code: 0 })
  })
})
