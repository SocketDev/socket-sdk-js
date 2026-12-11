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

// Diagnostics go to stderr so they never corrupt a consumer's stdout protocol.
function writeDebug(...args: unknown[]): void {
  process.stderr.write(`${format(...args)}\n`)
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
