/**
 * @file Filesystem helpers for SDK development tooling.
 */
import { existsSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export async function safeDelete(target: string): Promise<void> {
  await rm(target, { force: true, recursive: true })
}

export function safeDeleteSync(target: string): void {
  rmSync(target, { force: true, recursive: true })
}

export function findUpSync(
  name: string,
  { cwd = process.cwd() } = {},
): string | undefined {
  let directory = path.resolve(cwd)
  for (;;) {
    const candidate = path.join(directory, name)
    if (existsSync(candidate)) return candidate
    const parent = path.dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

export function findUpPackageJson(meta: ImportMeta): string {
  const file = findUpSync('package.json', {
    cwd: path.dirname(fileURLToPath(meta.url)),
  })
  if (!file) throw new Error('Unable to locate package.json')
  return file
}
