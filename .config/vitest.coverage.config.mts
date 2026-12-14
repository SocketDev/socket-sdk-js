/**
 * @file Shared coverage configuration for all vitest configs. Ensures
 *   consistent coverage thresholds and exclusions across test modes.
 */

import coveragePolicy from './cover.json' with { type: 'json' }

import type { CoverageOptions } from 'vitest'

/**
 * Base coverage configuration shared by all vitest config variants. Use this
 * for consistent coverage settings across regular and isolated test runs.
 */
export const baseCoverageConfig: CoverageOptions = {
  all: true,
  clean: true,
  exclude: [
    '**/*.config.*',
    '**/node_modules/**',
    '**/[.]**',
    '**/*.d.ts',
    '**/virtual:*',
    'coverage/**',
    'dist/**',
    'scripts/**',
    'types/**',
    'test/**',
    '**/*.mjs',
    '**/*.cjs',
    'src/types/**',
    'src/index.mts',
    'perf/**',
    // Explicit root-level exclusions
    '/scripts/**',
    '/test/**',
  ],
  ignoreClassMethods: ['constructor'],
  include: ['src/**/*.{ts,mts,cts}'],
  provider: 'v8',
  reporter: ['text', 'json', 'json-summary', 'html', 'lcov', 'clover'],
  skipFull: false,
}

/**
 * Standard coverage thresholds for main test suite.
 */
export const mainCoverageThresholds = coveragePolicy.thresholds
