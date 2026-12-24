/**
 * @file Utility tests for URL, path, promise, query, and user-agent behavior.
 */

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  hasProjectParent,
  isPathOutsideBase,
  normalizePath,
  trimTrailingSeparator,
} from '../../src/utils/file-paths.mts'

import { createUserAgentFromPkgJson } from '../../src/user-agent.mts'
import {
  normalizeBaseUrl,
  promiseWithResolvers,
  queryToSearchParams,
  resolveAbsPaths,
  resolveBasePath,
} from '../../src/utils.mts'

// =============================================================================
// URL Normalization
// =============================================================================

describe('URL Normalization', () => {
  describe('normalizeBaseUrl', () => {
    it('should add trailing slash if missing', () => {
      const result = normalizeBaseUrl('https://api.socket.dev')
      expect(result).toBe('https://api.socket.dev/')
    })

    it('should not modify URL that already has trailing slash', () => {
      const result = normalizeBaseUrl('https://api.socket.dev/')
      expect(result).toBe('https://api.socket.dev/')
    })

    it('should handle local URLs', () => {
      const result = normalizeBaseUrl('http://localhost:3000')
      expect(result).toBe('http://localhost:3000/')
    })

    it('should memoize results for performance', () => {
      const url = 'https://test.example.com'
      const result1 = normalizeBaseUrl(url)
      const result2 = normalizeBaseUrl(url)
      // Both calls should return the same reference (memoized)
      expect(result1).toBe(result2)
      expect(result1).toBe('https://test.example.com/')
    })
  })
})

// =============================================================================
// Path Resolution
// =============================================================================

describe('Path Resolution', () => {
  describe('isPathOutsideBase', () => {
    it.each([
      '..',
      '../package.json',
      '..\\package.json',
      '../dir\\package.json',
      '..\\dir/package.json',
      '/project/package.json',
      'D:\\project\\package.json',
      'D:/project/package.json',
      '\\\\server\\share\\package.json',
    ])('rejects %s', relative => {
      expect(isPathOutsideBase(relative)).toBe(true)
    })

    it.each(['', '.', '..foo', '..foo/package.json', 'dir\\package.json'])(
      'keeps %s inside the base',
      relative => {
        expect(isPathOutsideBase(relative)).toBe(false)
      },
    )
  })

  it('finds the project among a manifest path’s ancestors', () => {
    const fixture = mkdtempSync(path.join(tmpdir(), 'sdk-path-base-'))
    try {
      const project = path.join(fixture, 'project')
      const sibling = path.join(fixture, 'project-sibling')
      const nested = path.join(project, 'nested')
      mkdirSync(nested, { recursive: true })
      mkdirSync(sibling)
      const base = realpathSync.native(project)
      expect(hasProjectParent(path.join(nested, 'package.json'), base)).toBe(
        true,
      )
      expect(hasProjectParent(path.join(sibling, 'package.json'), base)).toBe(
        false,
      )
    } finally {
      rmSync(fixture, { force: true, recursive: true })
    }
  })

  it('trims a trailing separator and keeps the root', () => {
    expect(trimTrailingSeparator('/project/')).toBe('/project')
    expect(trimTrailingSeparator('/')).toBe('/')
  })

  describe('resolveBasePath', () => {
    it('should resolve relative path to absolute', () => {
      const result = resolveBasePath('.')
      expect(result).toBe(normalizePath(path.resolve('.')))
      expect(path.isAbsolute(result)).toBe(true)
    })

    it('should resolve nested relative path', () => {
      const result = resolveBasePath('./test')
      expect(result).toBe(normalizePath(path.resolve('test')))
      expect(result.endsWith('/test')).toBe(true)
    })

    it('should return absolute path unchanged', () => {
      // Use a truly absolute path for cross-platform testing
      const absolutePath = normalizePath(path.resolve('/tmp/test'))
      const result = resolveBasePath(absolutePath)
      expect(result).toBe(absolutePath)
    })

    it('should default to cwd when no argument provided', () => {
      const result = resolveBasePath()
      expect(result).toBe(normalizePath(path.resolve('.')))
    })
  })

  describe('resolveAbsPaths', () => {
    it('should resolve array of relative paths to absolute', () => {
      const paths = ['./package.json', './src/index.ts']
      const result = resolveAbsPaths(paths)

      expect(result).toHaveLength(2)
      /* Suffix-based assertions — matching a specific repo dir
       * name breaks when the test runs from a git worktree whose
       * path segment differs from the primary checkout.
       */
      expect(normalizePath(result[0]!)).toMatch(/\/package\.json$/)
      expect(normalizePath(result[1]!)).toMatch(/\/src\/index\.ts$/)
      for (let i = 0, { length } = result; i < length; i += 1) {
        expect(path.isAbsolute(result[i]!)).toBe(true)
      }
    })

    it('should handle absolute paths in array', () => {
      // Use truly absolute paths for cross-platform testing
      const path1 = normalizePath(path.resolve('/tmp/test.txt'))
      const path2 = normalizePath(path.resolve('/var/log/app.log'))
      const paths = [path1, path2]
      const result = resolveAbsPaths(paths)

      expect(result).toEqual([path1, path2])
    })

    it('should resolve relative to specified base path', () => {
      const paths = ['file1.txt', 'file2.txt']
      const basePath = normalizePath(path.resolve('/custom/base'))
      const result = resolveAbsPaths(paths, basePath)

      expect(result).toHaveLength(2)
      expect(result[0]).toBe(normalizePath(path.join(basePath, 'file1.txt')))
      expect(result[1]).toBe(normalizePath(path.join(basePath, 'file2.txt')))
    })

    it('should handle empty array', () => {
      const result = resolveAbsPaths([])
      expect(result).toEqual([])
    })

    it('should handle mixed absolute and relative paths', () => {
      const basePath = normalizePath(path.resolve('/base'))
      const absolutePath = normalizePath(path.resolve('/absolute.txt'))
      const paths = ['./relative.txt', absolutePath]
      const result = resolveAbsPaths(paths, basePath)

      expect(result[0]).toBe(normalizePath(path.join(basePath, 'relative.txt')))
      expect(result[1]).toBe(absolutePath)
    })
  })
})

// =============================================================================
// Promise Utilities
// =============================================================================

describe('Utility Functions - Promise Resolvers', () => {
  describe('promiseWithResolvers', () => {
    it('should return promise, resolve, and reject functions', () => {
      const { promise, reject, resolve } = promiseWithResolvers<string>()

      expect(promise).toBeInstanceOf(Promise)
      expect(typeof resolve).toBe('function')
      expect(typeof reject).toBe('function')
    })

    it('should resolve promise with provided value', async () => {
      const { promise, resolve } = promiseWithResolvers<number>()

      resolve(42)

      await expect(promise).resolves.toBe(42)
    })

    it('should reject promise with provided error', async () => {
      const { promise, reject } = promiseWithResolvers<string>()
      const error = new Error('Test error')

      reject(error)

      await expect(promise).rejects.toBe(error)
    })

    it('should work with complex types', async () => {
      const { promise, resolve } = promiseWithResolvers<{ data: string[] }>()
      const testData = { data: ['test', 'data'] }

      resolve(testData)

      const result = await promise
      expect(result).toEqual(testData)
      expect(result.data).toHaveLength(2)
    })
  })
})

// =============================================================================
// Query Parameter Normalization
// =============================================================================

describe('Query Parameter Normalization', () => {
  describe('queryToSearchParams', () => {
    it('should convert defaultBranch parameter to default_branch', () => {
      const params = { defaultBranch: 'main', other: 'value' }
      const result = queryToSearchParams(params)

      expect(result.toString()).toBe('default_branch=main&other=value')
    })

    it('should convert perPage parameter to per_page', () => {
      const params = { perPage: '50', other: 'value' }
      const result = queryToSearchParams(params)

      expect(result.toString()).toBe('per_page=50&other=value')
    })

    it('should filter out empty string values', () => {
      const params = { key1: '', key2: 'value', key3: '' }
      const result = queryToSearchParams(params)

      expect(result.toString()).toBe('key2=value')
    })

    it('should handle multiple parameters including defaultBranch', () => {
      const params = {
        active: 'true',
        count: '10',
        defaultBranch: 'develop',
        name: 'test-repo',
      }
      const result = queryToSearchParams(params)
      const resultString = result.toString()

      expect(resultString).toContain('default_branch=develop')
      expect(resultString).toContain('name=test-repo')
      expect(resultString).toContain('active=true')
      expect(resultString).toContain('count=10')
    })

    it('should handle empty defaultBranch parameter', () => {
      const params = { defaultBranch: '' }
      const result = queryToSearchParams(params)

      // Empty strings are filtered out by the function
      expect(result.toString()).toBe('')
    })

    it('should handle defaultBranch with special characters', () => {
      const params = { defaultBranch: 'feature/test-branch' }
      const result = queryToSearchParams(params)

      expect(result.toString()).toContain(
        'default_branch=feature%2Ftest-branch',
      )
    })

    it('should not affect other parameters', () => {
      const params = {
        anotherParam: '123',
        defaultBranch: 'master', // inclusive-language: external-api -- GitHub default-branch query param; legacy branch.
        regularParam: 'value',
      }
      const result = queryToSearchParams(params)
      const resultString = result.toString()

      expect(resultString).toContain('regularParam=value')
      expect(resultString).toContain('anotherParam=123')
      expect(resultString).toContain('default_branch=master') // inclusive-language: external-api -- mirrors fixture above.
      expect(resultString).not.toContain('defaultBranch=')
    })

    it('preserves keys and values that need no normalization', () => {
      const params = { key1: 'value1', key2: 'value2' }
      const result = queryToSearchParams(params)

      expect(result.get('key1')).toBe('value1')
      expect(result.get('key2')).toBe('value2')
      expect(result.toString()).toBe('key1=value1&key2=value2')
    })

    it('preserves repeated keys when normalizing a query', () => {
      const params = queryToSearchParams('tag=first&perPage=50&tag=second&tag=')

      expect(params.getAll('tag')).toEqual(['first', 'second'])
      expect(params.get('per_page')).toBe('50')
    })

    it('omits undefined values and preserves literal strings and false values', () => {
      const params = queryToSearchParams({
        missing: undefined,
        label: 'undefined',
        active: false,
        count: 0,
      })

      expect(Object.fromEntries(params)).toEqual({
        label: 'undefined',
        active: 'false',
        count: '0',
      })
    })

    it('should handle undefined/null/empty input', () => {
      expect(queryToSearchParams(undefined).toString()).toBe('')
      expect(queryToSearchParams(null).toString()).toBe('')
      expect(queryToSearchParams('').toString()).toBe('')
    })
  })
})

// =============================================================================
// User-Agent Generation
// =============================================================================

describe('User-Agent Generation', () => {
  describe('createUserAgentFromPkgJson', () => {
    it('should generate User-Agent without homepage', () => {
      const result = createUserAgentFromPkgJson({
        name: '@socketsecurity/sdk',
        version: '1.0.0',
      })
      expect(result).toBe('socketsecurity-sdk/1.0.0')
    })

    it('should generate User-Agent with homepage', () => {
      const result = createUserAgentFromPkgJson({
        homepage: 'https://socket.dev',
        name: '@socketsecurity/sdk',
        version: '1.0.0',
      })
      expect(result).toBe('socketsecurity-sdk/1.0.0 (https://socket.dev)')
    })

    it('should handle package names without scope', () => {
      const result = createUserAgentFromPkgJson({
        homepage: 'https://example.com',
        name: 'my-package',
        version: '2.5.3',
      })
      expect(result).toBe('my-package/2.5.3 (https://example.com)')
    })

    it('should replace @ and / in scoped package names', () => {
      const result = createUserAgentFromPkgJson({
        name: '@org/my-package',
        version: '1.2.3',
      })
      expect(result).toBe('org-my-package/1.2.3')
    })
  })
})
