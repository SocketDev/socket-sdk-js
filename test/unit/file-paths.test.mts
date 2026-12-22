/**
 * @file Portable path normalization tests.
 */

import { Buffer } from 'node:buffer'
import { pathToFileURL } from 'node:url'

import { describe, expect, it } from 'vitest'

import { normalizePath } from '../../src/utils/file-paths.mts'

describe('normalizePath', () => {
  it.each([
    ['', '.'],
    ['./', '.'],
    ['dir\\.\\nested//../file.json/', 'dir/file.json'],
    ['../../dir/../file.json', '../../file.json'],
    ['/dir/../..', '/'],
    ['C:', 'C:'],
    ['C:dir/../file.json', 'C:file.json'],
    ['C:\\dir\\..', 'C:/'],
    ['\\\\server\\share\\dir\\..\\file.json', '//server/share/file.json'],
    ['//server/share/../file.json', '//server/share/file.json'],
    ['\\\\?\\C:\\dir\\..', '//?/C:/'],
    ['//?/UNC/server/share/../file.json', '//?/UNC/server/share/file.json'],
    ['\\\\.\\pipe\\dir\\..\\socket', '//./pipe/socket'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizePath(input)).toBe(expected)
  })

  it('normalizes buffers and file URLs', () => {
    expect(normalizePath(Buffer.from('dir\\..\\file.json'))).toBe('file.json')
    const url = pathToFileURL('folder with spaces/file.json')
    expect(normalizePath(url)).toMatch(/\/folder with spaces\/file\.json$/)
  })

  it('uses the decoded pathname when a URL is not a local file URL', () => {
    expect(
      normalizePath(new URL('https://example.test/dir/file%20name.json')),
    ).toBe('/dir/file name.json')
  })

  it('recognizes MSYS drive paths on Windows', () => {
    expect(normalizePath('/x/dir/../file.json')).toBe(
      process.platform === 'win32' ? 'X:/file.json' : '/x/file.json',
    )
    expect(normalizePath('/x')).toBe(
      process.platform === 'win32' ? 'X:/' : '/x',
    )
  })
})
