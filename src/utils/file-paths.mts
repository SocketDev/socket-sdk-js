/**
 * @file File validation and portable paths for SDK manifest uploads.
 */
import { accessSync, constants } from 'node:fs'

export const isAbsolute = (value: string): boolean =>
  /^(?:[\\/]|[a-z]:[\\/])/iu.test(value)

export function normalizePath(value: string): string {
  return value.split('\\').join('/')
}

export function validateFiles(filepaths: readonly string[]): {
  invalidPaths: string[]
  validPaths: string[]
} {
  const invalidPaths: string[] = []
  const validPaths: string[] = []
  for (const filepath of filepaths) {
    try {
      accessSync(filepath, constants.R_OK)
      validPaths.push(filepath)
    } catch {
      invalidPaths.push(filepath)
    }
  }
  return { invalidPaths, validPaths }
}
