import process from 'node:process'

import { afterEach, expect, it, vi } from 'vitest'
import {
  debugLog,
  getDefaultLogger,
  logHeapUsage,
  perfTimer,
} from '../../../src/utils/diagnostics.mts'

const nextTurn = () => new Promise(resolve => setImmediate(resolve))

afterEach(async () => {
  await nextTurn()
  await nextTurn()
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

function mockStderrWrite() {
  return vi.spyOn(process.stderr, 'write').mockImplementation(((
    _chunk: unknown,
    done?: () => void,
  ) => {
    setImmediate(() => done?.())
    return true
  }) as typeof process.stderr.write)
}

it('writes selected namespaces and elapsed time to stderr', () => {
  const stdout = vi.spyOn(process.stdout, 'write')
  const stderr = mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', 'request perf')
  debugLog('request', 'begin')
  expect(stderr).toHaveBeenLastCalledWith(
    'request begin\n',
    expect.any(Function),
  )
  vi.spyOn(Date, 'now').mockReturnValueOnce(10).mockReturnValueOnce(17)
  perfTimer('upload', { batch: 3 })({ status: 201 })
  expect(stderr).toHaveBeenLastCalledWith(
    'upload { batch: 3, status: 201, duration: 7 }\n',
    expect.any(Function),
  )
  expect(stdout).not.toHaveBeenCalled()
})

it('ignores stderr errors only while its own writes are pending', async () => {
  mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  const listeners = process.stderr.listenerCount('error')
  debugLog('one')
  debugLog('two')
  expect(process.stderr.listenerCount('error')).toBe(listeners + 1)
  expect(process.stderr.emit('error', new Error('EPIPE'))).toBe(true)
  await nextTurn()
  debugLog('three')
  await nextTurn()
  expect(process.stderr.listenerCount('error')).toBe(listeners + 1)
  await nextTurn()
  await nextTurn()
  expect(process.stderr.listenerCount('error')).toBe(listeners)
})

it('skips writes once stderr is no longer writable', () => {
  const stderr = mockStderrWrite()
  const writable = vi
    .spyOn(process.stderr, 'writable', 'get')
    .mockReturnValue(false)
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  debugLog('dropped')
  writable.mockRestore()
  expect(stderr).not.toHaveBeenCalled()
})

it('logs heap usage only when the heap namespace is named', () => {
  const stderr = mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', '*')
  logHeapUsage()
  vi.stubEnv('SOCKET_DEBUG', '1')
  logHeapUsage()
  expect(stderr).not.toHaveBeenCalled()
  vi.stubEnv('SOCKET_DEBUG', 'sdk,heap')
  logHeapUsage()
  expect(stderr).toHaveBeenCalledWith(
    expect.stringMatching(/^heap used: \d+MB\n$/u),
    expect.any(Function),
  )
})
