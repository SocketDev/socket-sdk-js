/**
 * @file File validation and portable paths for SDK manifest uploads.
 */
import { accessSync, constants, realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import type { Buffer } from 'node:buffer'

export const isAbsolute = (value: string): boolean =>
  /^(?:[\\/]|[a-z]:[\\/])/iu.test(value)

export function toUnixPath(value: string): string {
  return value.replaceAll('\\', '/')
}

/**
 * Normalize a portable path. Use real paths to check filesystem containment.
 */
export function normalizePath(value: string | Buffer | URL): string {
  let text: string
  if (typeof value === 'string') {
    text = value
  } else if (value instanceof URL) {
    try {
      text =
        value.protocol === 'file:'
          ? fileURLToPath(value)
          : decodeURIComponent(value.pathname)
    } catch {
      text = decodeURIComponent(value.pathname)
    }
  } else {
    text = value.toString('utf8')
  }

  let portable = toUnixPath(text)
  if (process.platform === 'win32') {
    portable = portable.replace(/^\/([a-z])(?:\/|$)/i, (_, drive: string) => {
      return `${drive.toUpperCase()}:/`
    })
  }

  // Keep UNC shares and device names outside the dot-segment walk.
  const sharedRoot = portable.match(
    /^\/\/(?:[?.]\/(?:unc\/[^/]+\/[^/]+|[^/]+)|[^/]+\/+[^/]+)(?=\/|$)/i,
  )?.[0]
  if (sharedRoot) {
    const root = `//${sharedRoot.slice(2).replace(/\/{2,}/g, '/')}`
    const suffix = path.posix.normalize(`/${portable.slice(sharedRoot.length)}`)
    if (suffix === '/' && !/[a-z]:$/i.test(root)) {
      return root
    }
    return root + trimTrailingSeparator(suffix)
  }

  const drive = portable.match(/^[a-z]:/i)?.[0] ?? ''
  const normalized = path.posix.normalize(portable.slice(drive.length))
  if (drive && normalized === '.') {
    return drive
  }
  return drive + trimTrailingSeparator(normalized)
}

export function trimTrailingSeparator(value: string): string {
  return value.length > 1 && value.endsWith('/') ? value.slice(0, -1) : value
}

export function isPathOutsideBase(relative: string): boolean {
  if (
    relative.charCodeAt(0) === 46 /* . */ &&
    relative.charCodeAt(1) === 46 /* . */
  ) {
    if (relative.length === 2) {
      return true
    }
    const code = relative.charCodeAt(2)
    return code === 47 /* / */ || code === 92 /* \ */
  }
  return path.win32.isAbsolute(relative)
}

export function tryRealpath(filepath: string): string | undefined {
  try {
    return realpathSync.native(filepath)
  } catch {
    return undefined
  }
}

export class ManifestPathError extends Error {}

// A checked file or directory may turn into a link while the SDK waits
// for a validation callback, a cache lookup, or a retry.
export function checkedReadPath(target: string | undefined): string {
  if (!target || tryRealpath(target) !== target) {
    throw new ManifestPathError(
      'Manifest path changed after validation. Run the scan again.',
    )
  }
  return target
}

// A project can have several names (e.g. /tmp and /private/tmp). Check
// every parent because a linked directory may itself point outside.
export function hasProjectParent(filepath: string, realBase: string): boolean {
  let dir = path.dirname(filepath)
  for (;;) {
    if (!isPathOutsideBase(path.relative(realBase, realpathSync.native(dir)))) {
      return true
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      return false
    }
    dir = parent
  }
}

/**
 * Split `filepaths` into readable files and files that cannot be uploaded. A
 * path under `basePath` must also resolve under it, so a symlink cannot pull
 * an outside file into the upload under an in-project name.
 */
export function validateFiles(
  filepaths: readonly string[],
  basePath: string,
): {
  invalidPaths: string[]
  realBase: string | undefined
  validPaths: string[]
  readPaths: Map<string, string>
} {
  const base = path.resolve(basePath)
  const realBase = tryRealpath(base)
  const readPaths = new Map<string, string>()
  const invalidPaths: string[] = []
  const validPaths: string[] = []
  for (const filepath of filepaths) {
    try {
      // Pin the checked target. Only explicitly external files may
      // resolve outside the project, even when its path has an alias.
      const readPath = realpathSync.native(filepath)
      if (
        !realBase ||
        (isPathOutsideBase(path.relative(realBase, readPath)) &&
          (!isPathOutsideBase(path.relative(base, filepath)) ||
            hasProjectParent(filepath, realBase)))
      ) {
        invalidPaths.push(filepath)
        continue
      }
      accessSync(readPath, constants.R_OK)
      readPaths.set(filepath, readPath)
      validPaths.push(filepath)
    } catch {
      invalidPaths.push(filepath)
    }
  }
  return { invalidPaths, readPaths, realBase, validPaths }
}
