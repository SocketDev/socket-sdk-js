/**
 * @file SDK debug output and request timing.
 */
import process from 'node:process'
import { format } from 'node:util'

import { isErrnoException } from './values.mts'

const logger = {
  done: (...args: unknown[]) => console.log(...args),
  error: (...args: unknown[]) => console.error(...args),
  fail: (...args: unknown[]) => console.error(...args),
  info: (...args: unknown[]) => console.info(...args),
  log: (...args: unknown[]) => console.log(...args),
  progress: (...args: unknown[]) => console.log(...args),
  step: (...args: unknown[]) => console.log(...args),
  substep: (...args: unknown[]) => console.log(...args),
  success: (...args: unknown[]) => console.log(...args),
  warn: (...args: unknown[]) => console.warn(...args),
}

export function getDefaultLogger(): typeof logger {
  return logger
}

function ignoreWriteError(): void {}

function writeDebug(...args: unknown[]): void {
  const { stderr } = process
  if (!stderr.writable) {
    return
  }
  const line = `${format(...args)}\n`
  try {
    stderr.write(line, error => {
      // Node calls the write callback before emitting the error on this stream.
      // Queued writes may share one error, and a destroyed stream may emit none.
      if (
        !isErrnoException(error) ||
        error.code !== 'EPIPE' ||
        stderr.listenerCount('error', ignoreWriteError)
      ) {
        return
      }
      stderr.on('error', ignoreWriteError)
      setImmediate(() => stderr.off('error', ignoreWriteError))
    })
  } catch (error) {
    if (!isErrnoException(error) || error.code !== 'EPIPE') {
      throw error
    }
  }
}

function isDebugNs(namespace: string, message?: string): boolean {
  const setting = process.env['SOCKET_DEBUG']
  if (!setting) {
    return false
  }
  return setting
    .split(/[ ,]+/)
    .some(
      value =>
        value === namespace ||
        value === message ||
        (namespace !== 'heap' && (value === '*' || value === '1')),
    )
}

export function debugLog(message: string, ...details: unknown[]): void {
  if (isDebugNs('sdk', message)) {
    writeDebug(message, ...details)
  }
}

// Runs at import time, so only an explicit `heap` namespace enables it.
export function logHeapUsage(): void {
  if (!isDebugNs('heap')) {
    return
  }
  const { heapUsed } = process.memoryUsage()
  writeDebug(`heap used: ${Math.round(heapUsed / 1024 / 1024)}MB`)
}

export function perfTimer(
  label: string,
  context?: Record<string, unknown>,
): (result: Record<string, unknown>) => void {
  if (!isDebugNs('perf')) {
    return () => {}
  }
  const start = Date.now()
  return result =>
    writeDebug(label, {
      ...context,
      ...result,
      duration: Date.now() - start,
    })
}
