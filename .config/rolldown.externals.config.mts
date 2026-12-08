/**
 * @file Bundle vendored external entry points for SDK consumers.
 */

import path from 'node:path'

import {
  createNodeProtocolPlugin,
  SDK_BUNDLE_COMMENTS,
} from './rolldown.config.mts'
import { REPO_ROOT } from '../scripts/paths/repo.mts'

import type { OutputOptions, RolldownOptions } from 'rolldown'

const rootPath = REPO_ROOT
const srcPath = path.join(rootPath, 'src')
const distPath = path.join(rootPath, 'dist')

const MIME_DB_STUB = `module.exports = {
  "application/json": { source: "iana", charset: "UTF-8", compressible: true },
  "application/octet-stream": { source: "iana", compressible: false },
  "multipart/form-data": { source: "iana" }
}`

export const externalsBuildConfig: RolldownOptions & {
  output: OutputOptions
} = {
  experimental: { attachDebugInfo: 'none' },
  input: {
    // The input key carries the `external/` prefix so the bundle lands at
    // `dist/external/form-data.js`, mirroring `src/external/form-data.js`.
    'external/form-data': path.join(srcPath, 'external/form-data.js'),
  },
  output: {
    comments: SDK_BUNDLE_COMMENTS,
    dir: distPath,
    format: 'cjs',
    entryFileNames: '[name].js',
    exports: 'auto',
    minify: false,
    banner: '"use strict";',
  },
  platform: 'node',
  plugins: [
    // Uploads use three MIME types from the full mime-db database.
    {
      name: 'upload-mime-types',
      load(id) {
        if (id.endsWith('/mime-db/db.json')) {
          return {
            code: MIME_DB_STUB,
            moduleType: 'js',
            moduleSideEffects: false,
          }
        }
        return undefined
      },
    },
    createNodeProtocolPlugin(),
  ],
}
