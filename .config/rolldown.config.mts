/**
 * @file Node bundle configuration for the SDK and testing entry points.
 */

import { readFileSync } from 'node:fs'
import Module from 'node:module'
import path from 'node:path'
import process from 'node:process'

import { envAsBoolean } from '../scripts/utils/env.mts'

import { REPO_ROOT } from '../scripts/paths/repo.mts'

import type { OutputOptions, Plugin, RolldownOptions } from 'rolldown'

export const SDK_BUNDLE_COMMENTS = {
  annotation: true,
  jsdoc: false,
  legal: true,
}

// The MIT license requires us to include Noble's copyright and permission
// notice when we ship its SHA-256 code. The SHA-256 modules have no license
// comment for Rolldown to keep, so both builds add the full notice as a banner.
// Read LICENSE from the installed package so the notice follows the version we
// bundle. A banner keeps the notice with the JavaScript when it is copied on
// its own, such as when someone hosts the browser bundle separately.
const nobleHashesLicense = readFileSync(
  new URL('./LICENSE', import.meta.resolve('@noble/hashes/sha2.js')),
  'utf8',
)
export const NOBLE_HASHES_NOTICE = `/*!\n${nobleHashesLicense.trimEnd()}\n*/`

const rootPath = REPO_ROOT
const srcPath = path.join(rootPath, 'src')
const distPath = path.join(rootPath, 'dist')
// Own-vendored-externals prefix for the scoped external() match below.
const srcExternalPath = path.join(srcPath, 'external') + path.sep

const packageJson = JSON.parse(
  readFileSync(path.join(rootPath, 'package.json'), 'utf8'),
) as { dependencies?: Record<string, string> | undefined }
const externalDependencies = Object.keys(packageJson.dependencies || {})

/**
 * Rewrite bare Node builtin imports to the `node:` protocol + externalize them,
 * so a dependency's `require('fs')` doesn't leak into the bundle. Ported from
 * the esbuild onResolve plugin to a rolldown resolveId hook.
 */
export function createNodeProtocolPlugin(): Plugin {
  const builtins = new Set(
    Module.builtinModules.filter(m => !m.startsWith('node:')),
  )
  return {
    name: 'node-protocol',
    resolveId(source) {
      if (builtins.has(source)) {
        return { __proto__: null, id: `node:${source}`, external: true }
      }
      return undefined
    },
  }
}

export const buildConfig: RolldownOptions & { output: OutputOptions } = {
  experimental: { attachDebugInfo: 'none' },
  // Runtime deps stay external (consumers install them); node: builtins are
  // externalized by the node-protocol plugin. The SDK's OWN vendored
  // `src/external/*` shims are externalized so consumers' relative
  // `require('./external/form-data.js')` calls survive verbatim and resolve
  // against the separately built self-contained `dist/external/*` bundles.
  //
  external: (id: string, importer?: string | undefined) => {
    if (externalDependencies.includes(id)) {
      return true
    }
    const resolved = path.isAbsolute(id)
      ? id
      : id.startsWith('.') && importer
        ? path.resolve(path.dirname(importer), id)
        : undefined
    return resolved !== undefined && resolved.startsWith(srcExternalPath)
  },
  input: {
    index: path.join(srcPath, 'index.mts'),
    testing: path.join(srcPath, 'testing.mts'),
  },
  output: {
    comments: SDK_BUNDLE_COMMENTS,
    dir: distPath,
    format: 'cjs',
    entryFileNames: '[name].js',
    minify: false,
    sourcemap: envAsBoolean(process.env['COVERAGE']),
    banner: `"use strict";\n${NOBLE_HASHES_NOTICE}`,
  },
  platform: 'node',
  plugins: [createNodeProtocolPlugin()],
  transform: {
    define: {
      'process.env.NODE_ENV': JSON.stringify(
        process.env['NODE_ENV'] || 'production',
      ),
    },
    target: 'node18',
  },
}
