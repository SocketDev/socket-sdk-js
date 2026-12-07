/**
 * @file Environment checks for SDK tooling.
 */
import process from 'node:process'

export function isWin32(): boolean {
  return process.platform === 'win32'
}

export function envAsBoolean(value: string | undefined): boolean {
  return /^(?:1|true|yes|on)$/iu.test(value ?? '')
}
