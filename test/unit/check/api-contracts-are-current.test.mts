/**
 * @file Contract freshness checks run offline and return a failing status on
 *   drift.
 */

import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { runMain } from '../../../scripts/cli.mts'

const mocks = vi.hoisted(() => ({
  error: vi.fn(),
  generate: vi.fn<() => Promise<string[]>>(),
  runMain: vi.fn<typeof runMain>(),
}))

vi.mock(import('../../../src/utils/diagnostics.mts'), async importOriginal => ({
  ...(await importOriginal()),
  getDefaultLogger: () =>
    ({ error: mocks.error }) as ReturnType<
      Awaited<ReturnType<typeof importOriginal>>['getDefaultLogger']
    >,
}))

vi.mock(import('../../../scripts/cli.mts'), () => ({
  isMainModule: () => true,
  runMain: mocks.runMain,
}))
vi.mock(import('../../../scripts/generate-sdk.mts'), () => ({
  generateSdkContracts: mocks.generate,
}))

async function runContractCheck(): Promise<unknown> {
  await import('../../../scripts/check/api-contracts-are-current.mts')
  const { 0: main } = mocks.runMain.mock.calls[0]!
  return await main()
}

describe('API contract freshness entry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    mocks.generate.mockResolvedValue([])
  })

  it('checks both local contracts without writing when artifacts are current', async () => {
    await expect(runContractCheck()).resolves.toBe(0)
    expect(mocks.runMain).toHaveBeenCalledOnce()
    expect(mocks.generate).toHaveBeenCalledExactlyOnceWith({
      rootPath: path.resolve(import.meta.dirname, '../../..'),
      offline: true,
      check: true,
    })
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('returns a failing status when any generated contract differs', async () => {
    mocks.generate.mockResolvedValue(['types/api-v1.d.ts'])
    await expect(runContractCheck()).resolves.toBe(1)
    expect(mocks.runMain).toHaveBeenCalledOnce()
    expect(mocks.error).toHaveBeenCalledOnce()
  })

  it('propagates a generator failure to the CLI runner', async () => {
    const failure = Object.assign(new Error('Fixture contract failure'), {
      code: 'ENOENT',
    })
    mocks.generate.mockRejectedValue(failure)
    await expect(runContractCheck()).rejects.toBe(failure)
    expect(mocks.runMain).toHaveBeenCalledOnce()
    expect(mocks.error).not.toHaveBeenCalled()
  })
})
