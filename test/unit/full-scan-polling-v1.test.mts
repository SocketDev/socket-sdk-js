import nock from 'nock'
import { describe, expect, it, vi } from 'vitest'
import { createSdkApiContext } from '../../src/api-client.mts'
import {
  defaultFullScanPollRuntime,
  pollOrgFullScanV1,
} from '../../src/full-scan-polling-v1.mts'
import { setupNockEnvironment } from '../utils/environment.mts'

describe('full-scan polling deadlines and failures', () => {
  setupNockEnvironment()
  const origin = 'https://api.socket.dev'
  const requestPath = '/v1/orgs/example/full-scans/sample'
  const context = createSdkApiContext({ baseUrl: origin + '/v0/', retries: 0 })

  it('cancels a pending default poll delay', async () => {
    const controller = new AbortController()
    const pending = defaultFullScanPollRuntime.sleep(60_000, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('returns a failed request without polling again', async () => {
    nock(origin).get(requestPath).reply(404, { message: 'missing' })
    expect(await pollOrgFullScanV1(context, 'example', 'sample')).toMatchObject(
      { success: false, status: 404 },
    )
  })

  it('skips a delay that would exceed the remaining timeout', async () => {
    nock(origin)
      .get(requestPath)
      .reply(202, { status: 'processing', id: 'sample' })
    const sleep = vi.fn(async () => {})
    await expect(
      pollOrgFullScanV1(context, 'example', 'sample', {
        maxPollMs: 10000,
        pollIntervalMs: 20000,
        runtime: { now: () => 0, sleep },
      }),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('still processing') },
    })
    expect(sleep).not.toHaveBeenCalled()
  })
})
