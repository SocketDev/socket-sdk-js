/**
 * @file Shared cancellation and explicit client signal behavior.
 */
import { execFileSync } from 'node:child_process'
import { expect, it, vi } from 'vitest'
import {
  getAbortController,
  getAbortSignal,
  SocketSdk,
} from '../../../src/index.mts'
import { sleep } from '../../../src/utils/lifecycle.mts'
import { createPublicApiServer } from '../../utils/public-api-server.mts'

it('rejects a pending delay with the supplied abort reason', async () => {
  const controller = new AbortController()
  const pending = sleep(60000, controller.signal)
  const reason = new Error('cancelled')
  controller.abort(reason)
  await expect(pending).rejects.toBe(reason)
})

it('lets the caller cancel in-flight default requests independently of explicit client signals', async () => {
  const reason = new Error('Application shutdown')
  const requested = Promise.withResolvers<void>()
  let requests = 0
  const server = await createPublicApiServer((request, response) => {
    request.resume()
    requests += 1
    if (requests === 1) requested.resolve()
    else response.end('{"quota":10}')
  })
  try {
    const options = { baseUrl: server.baseUrl, retries: 0 }
    const client = new SocketSdk('test-token', options)
    const independent = new SocketSdk('test-token', {
      ...options,
      signal: new AbortController().signal,
    })
    const pending = client.getQuota()
    await requested.promise
    const controller = getAbortController()
    expect(getAbortSignal()).toBe(controller.signal)
    controller.abort(reason)
    await expect(pending).rejects.toThrow()
    expect(getAbortSignal().reason).toBe(reason)
    await expect(independent.getQuota()).resolves.toMatchObject({
      success: true,
      data: { quota: 10 },
    })
  } finally {
    await server.close()
  }
})

it('supports cancellation in a browser that has no process object', async () => {
  vi.resetModules()
  const lifecycle = await import('../../../src/utils/lifecycle.mts')
  vi.stubGlobal('process', undefined)
  try {
    const controller = lifecycle.getAbortController()
    controller.abort('unload')
    expect(lifecycle.getAbortSignal().reason).toBe('unload')
  } finally {
    vi.unstubAllGlobals()
  }
})

it.skipIf(process.platform === 'win32')(
  'leaves signal handling to the Node application',
  () => {
    const moduleUrl = new URL(
      '../../../src/utils/lifecycle.mts',
      import.meta.url,
    ).href
    // Use a child process so SIGTERM cannot interfere with Vitest's own handlers.
    const script = `
    import assert from 'node:assert/strict'
    import { once } from 'node:events'
    import { getAbortController, getAbortSignal } from ${JSON.stringify(moduleUrl)}
    const signal= getAbortSignal()
    assert.equal(process.listenerCount('SIGTERM'), 0)
    process.once('SIGTERM', () => getAbortController().abort('shutdown'))
    const aborted = once(signal, 'abort')
    const keepAlive = setInterval(() => {}, 1000)
    try {
      process.kill(process.pid, 'SIGTERM')
      await aborted
      assert.equal(signal.reason, 'shutdown')
    } finally {
      clearInterval(keepAlive)
    }
  `
    execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      timeout: 5000,
    })
  },
)
