import process from 'node:process'

import { afterEach, expect, it, vi } from 'vitest'
import {
  debugLog,
  getDefaultLogger,
  logHeapUsage,
  perfTimer,
} from '../../../src/utils/diagnostics.mts'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('routes each logger method to its console destination', () => {
  const logger = getDefaultLogger()
  const routes = {
    log: ['log', 'progress', 'done', 'step', 'substep', 'success'],
    info: ['info'],
    error: ['error', 'fail'],
    warn: ['warn'],
  } as const
  for (const [target, methods] of Object.entries(routes)) {
    const spy = vi
      .spyOn(console, target as keyof typeof routes)
      .mockImplementation(() => {})
    for (const method of methods) {
      logger[method](method)
      expect(spy).toHaveBeenLastCalledWith(method)
    }
  }
})

it('writes selected namespaces and elapsed time to stderr', () => {
  const stdout = vi.spyOn(process.stdout, 'write')
  const stderr = vi
    .spyOn(process.stderr, 'write')
    .mockImplementation(() => true)
  vi.stubEnv('SOCKET_DEBUG', 'request perf')
  debugLog('request', 'begin')
  expect(stderr).toHaveBeenLastCalledWith('request begin\n')
  vi.spyOn(Date, 'now').mockReturnValueOnce(10).mockReturnValueOnce(17)
  perfTimer('upload', { batch: 3 })({ status: 201 })
  expect(stderr).toHaveBeenLastCalledWith(
    'upload { batch: 3, status: 201, duration: 7 }\n',
  )
  expect(stdout).not.toHaveBeenCalled()
})

it('logs heap usage only when the heap namespace is named', () => {
  const stderr = vi
    .spyOn(process.stderr, 'write')
    .mockImplementation(() => true)
  vi.stubEnv('SOCKET_DEBUG', '*')
  logHeapUsage()
  vi.stubEnv('SOCKET_DEBUG', '1')
  logHeapUsage()
  expect(stderr).not.toHaveBeenCalled()
  vi.stubEnv('SOCKET_DEBUG', 'sdk,heap')
  logHeapUsage()
  expect(stderr).toHaveBeenCalledWith(
    expect.stringMatching(/^heap used: \d+MB\n$/u),
  )
})
