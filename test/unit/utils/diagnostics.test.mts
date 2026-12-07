import { afterEach, expect, it, vi } from 'vitest'
import {
  debugLog,
  getDefaultLogger,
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

it('logs selected namespaces and reports elapsed time with context', () => {
  const spy = vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.stubEnv('SOCKET_DEBUG', 'request perf')
  debugLog('request', 'begin')
  expect(spy).toHaveBeenCalledWith('request', 'begin')
  vi.spyOn(Date, 'now').mockReturnValueOnce(10).mockReturnValueOnce(17)
  perfTimer('upload', { batch: 3 })({ status: 201 })
  expect(spy).toHaveBeenCalledWith('upload', {
    batch: 3,
    status: 201,
    duration: 7,
  })
})
