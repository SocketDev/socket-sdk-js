/**
 * @file SDK debug output and request timing.
 */
import process from 'node:process'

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

export function isDebugNs(namespace: string): boolean {
  const setting = process.env['SOCKET_DEBUG'] ?? ''
  return setting
    .split(/[ ,]+/u)
    .some(value => value === '*' || value === '1' || value === namespace)
}

export function debugLog(message: string, ...details: unknown[]): void {
  if (isDebugNs('sdk') || isDebugNs(message)) console.debug(message, ...details)
}

export function perfTimer(
  label: string,
  context?: Record<string, unknown>,
): (result: Record<string, unknown>) => void {
  if (!isDebugNs('perf')) return () => {}
  const start = Date.now()
  return result =>
    console.debug(label, {
      ...context,
      ...result,
      duration: Date.now() - start,
    })
}
