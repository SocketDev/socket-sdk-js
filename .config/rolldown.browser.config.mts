/**
 * @file Self-contained browser bundle with the SDK fetch transport.
 */

import path from 'node:path'

import { createNodeBuiltinShimPlugin } from './rolldown/browser-node-shims.mts'
import { NOBLE_HASHES_NOTICE, SDK_BUNDLE_COMMENTS } from './rolldown.config.mts'
import { REPO_ROOT } from '../scripts/paths/repo.mts'

import type { OutputOptions, RolldownOptions } from 'rolldown'

const rootPath = REPO_ROOT
const srcPath = path.join(rootPath, 'src')
const distPath = path.join(rootPath, 'dist')

export const browserBuildConfig: RolldownOptions & { output: OutputOptions } = {
  experimental: { attachDebugInfo: 'none' },
  external: [],
  input: {
    browser: path.join(srcPath, 'index.mts'),
  },
  // `node:fs` is both statically imported (file validation, file-upload,
  // full-scans, quota-utils) and dynamically imported (socket-sdk-class's
  // node-only download path). Once the shim collapses every reference to one
  // virtual module the dynamic import can't split into its own chunk — which is
  // exactly what we want (a self-contained bundle), so silence the advisory.
  onLog(level, log, defaultHandler) {
    if (log.code === 'INEFFECTIVE_DYNAMIC_IMPORT') {
      return
    }
    defaultHandler(level, log)
  },
  output: {
    banner: NOBLE_HASHES_NOTICE,
    comments: SDK_BUNDLE_COMMENTS,
    dir: distPath,
    entryFileNames: '[name].js',
    format: 'esm',
    minify: false,
    sourcemap: false,
  },
  platform: 'browser',
  plugins: [
    {
      name: 'browser-sdk-transport',
      resolveId(source, importer) {
        if (
          importer &&
          source.startsWith('.') &&
          path.resolve(path.dirname(importer), source) ===
            path.join(srcPath, 'transport/request.mts')
        ) {
          return path.join(srcPath, 'transport/request-browser.mts')
        }
        return undefined
      },
    },
    createNodeBuiltinShimPlugin(),
  ],
  resolve: {
    conditionNames: ['browser', 'import', 'module', 'default'],
  },
  transform: {
    define: {
      'process.env.NODE_ENV': JSON.stringify(
        process.env['NODE_ENV'] || 'production',
      ),
    },
  },
}
