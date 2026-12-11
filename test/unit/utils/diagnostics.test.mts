import process from 'node:process'
import { setImmediate as nextTurn } from 'node:timers/promises'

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

function mockStderrWrite() {
  return vi.spyOn(process.stderr, 'write').mockReturnValue(true)
}

function finishWrite(callback: unknown, error: Error | null) {
  if (typeof callback !== 'function') {
    throw new Error('Missing write callback')
  }
  callback(error)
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

it('leaves host error handling alone before and after a successful write', () => {
  const stderr = mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  const listeners = process.stderr.listenerCount('error')
  debugLog('one')
  expect(process.stderr.listenerCount('error')).toBe(listeners)
  finishWrite(stderr.mock.calls[0]?.[1], null)
  expect(process.stderr.listenerCount('error')).toBe(listeners)
})

it('handles failed write callbacks through the next turn, then releases stderr', async () => {
  const stderr = mockStderrWrite()
  const hostListener = vi.fn()
  process.stderr.on('error', hostListener)
  try {
    vi.stubEnv('SOCKET_DEBUG', 'sdk')
    const listeners = process.stderr.listenerCount('error')
    debugLog('one')
    debugLog('two')
    const error = Object.assign(new Error('closed pipe'), { code: 'EPIPE' })
    for (const call of stderr.mock.calls) {
      finishWrite(call[1], error)
    }
    expect(process.stderr.listenerCount('error')).toBe(listeners + 1)
    process.stderr.emit('error', error)
    expect(hostListener).toHaveBeenCalledWith(error)
    await nextTurn()
    expect(process.stderr.listenerCount('error')).toBe(listeners)
  } finally {
    process.stderr.off('error', hostListener)
  }
})

it('releases stderr when a broken pipe emits no error event', async () => {
  const stderr = mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  const listeners = process.stderr.listenerCount('error')
  debugLog('one')
  const error = Object.assign(new Error('closed pipe'), { code: 'EPIPE' })
  finishWrite(stderr.mock.calls[0]?.[1], error)
  await nextTurn()
  expect(process.stderr.listenerCount('error')).toBe(listeners)
})

it('leaves other failed write callbacks to the host', () => {
  const stderr = mockStderrWrite()
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  const listeners = process.stderr.listenerCount('error')
  debugLog('one')
  finishWrite(stderr.mock.calls[0]?.[1], new Error('write failed'))
  expect(process.stderr.listenerCount('error')).toBe(listeners)
})

it('handles a synchronous broken pipe without leaving a listener behind', () => {
  const error = Object.assign(new Error('closed pipe'), { code: 'EPIPE' })
  vi.spyOn(process.stderr, 'write').mockImplementation(() => {
    throw error
  })
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  const listeners = process.stderr.listenerCount('error')
  expect(() => debugLog('one')).not.toThrow()
  expect(process.stderr.listenerCount('error')).toBe(listeners)
})

it('preserves other synchronous write errors', () => {
  const error = new Error('unexpected write failure')
  vi.spyOn(process.stderr, 'write').mockImplementation(() => {
    throw error
  })
  vi.stubEnv('SOCKET_DEBUG', 'sdk')
  expect(() => debugLog('one')).toThrow(error)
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
