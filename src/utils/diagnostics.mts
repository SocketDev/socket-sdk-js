/**
 * @file SDK debug output and request timing.
 */
import process from 'node:process'
import { format } from 'node:util'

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

function debugNamespaces(): string[] {
  return (process.env['SOCKET_DEBUG'] ?? '').split(/[ ,]+/u)
}

let pendingWrites = 0
let ignoringWriteErrors = false

function ignoreWriteError(): void {}

// Diagnostics go to stderr so they never corrupt a consumer's stdout protocol.
// While the SDK's own writes are pending, a closed stderr (EPIPE) must not
// crash the host app; the listener is removed once those writes settle.
function writeDebug(...args: unknown[]): void {
  const { stderr } = process
  if (!stderr.writable) return
  const line = `${format(...args)}\n`
  pendingWrites += 1
  if (!ignoringWriteErrors) {
    ignoringWriteErrors = true
    stderr.on('error', ignoreWriteError)
  }
  stderr.write(line, () => {
    pendingWrites -= 1
    setImmediate(() => {
      if (pendingWrites === 0 && ignoringWriteErrors) {
        ignoringWriteErrors = false
        stderr.off('error', ignoreWriteError)
      }
    })
  })
}

function isDebugNs(namespace: string): boolean {
  return debugNamespaces().some(
    value => value === '*' || value === '1' || value === namespace,
  )
}

export function debugLog(message: string, ...details: unknown[]): void {
  if (isDebugNs('sdk') || isDebugNs(message)) writeDebug(message, ...details)
}

// Runs at import time, so only an explicit `heap` namespace enables it.
export function logHeapUsage(): void {
  if (!debugNamespaces().includes('heap')) return
  const { heapUsed } = process.memoryUsage()
  writeDebug(`heap used: ${Math.round(heapUsed / 1024 / 1024)}MB`)
}

export function perfTimer(
  label: string,
  context?: Record<string, unknown>,
): (result: Record<string, unknown>) => void {
  if (!isDebugNs('perf')) return () => {}
  const start = Date.now()
  return result =>
    writeDebug(label, {
      ...context,
      ...result,
      duration: Date.now() - start,
    })
}
