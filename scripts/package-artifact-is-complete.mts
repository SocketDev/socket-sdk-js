#!/usr/bin/env node
/**
 * @file Verifies entry points and declaration resolution in the SDK tarball.
 */

import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  symlink,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

import { RETIRED_API_TOKEN } from '../test/utils/constants.mts'

import { safeDelete } from './utils/files.mts'
import { throwRejectedResults } from './utils/throw-rejected-results.mts'
import { spawn } from './utils/child.mts'

import { isMainModule } from './cli.mts'
import { runMain } from './cli.mts'

import type { ScriptMeta } from './cli.mts'

const toolingRoot = path.resolve(import.meta.dirname, '..')

type ArtifactManifest = {
  exports: Record<string, unknown>
  main: string
  types: string
}

function artifactExportTargets(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value]
  }
  if (value === null || typeof value !== 'object') {
    return []
  }
  return Object.entries(value).flatMap(([condition, target]) =>
    condition === 'source' ? [] : artifactExportTargets(target),
  )
}

function artifactConsumerSource(manifest: ArtifactManifest): string {
  const exports = Object.entries(manifest.exports).filter(
    ([, value]) =>
      value !== null && typeof value === 'object' && 'types' in value,
  )
  const declarationImports = exports.map(([subpath], index) => {
    const specifier = `sdk-artifact${subpath === '.' ? '' : subpath.slice(1)}`
    return `export type * as SdkEntry${index} from ${JSON.stringify(specifier)}`
  })
  return `${declarationImports.join('\n')}

import type { PurlFileListData, SocketSdk } from 'sdk-artifact'
declare const sdk: SocketSdk
const listing = await sdk.getPurlFileList('pkg:npm/lodash@4.17.21')
if (listing.success) {
  const data: PurlFileListData = listing.data
  for (const entry of data.files) {
    if (entry.type === 'file') {
      const hash: string = entry.hash
      void hash
    }
  }
}
void sdk.getOrgAlertsList('example-org', {
  'filters.artifactName': 'lodash',
  'filters.artifactType.notIn': undefined,
})
void sdk.getOrgAlertsList('example-org', {
  // @ts-expect-error misspelled filter keys must fail
  'filters.artifactTypo': 'npm',
})`
}

async function checkArtifactDeclarations(
  directory: string,
  manifest: ArtifactManifest,
): Promise<void> {
  const typesDirectory = path.join(directory, 'node_modules/@types')
  await mkdir(typesDirectory, { recursive: true })
  const configPath = path.join(directory, 'tsconfig.json')
  const consumerSource = artifactConsumerSource(manifest)
  const config = JSON.stringify({
    compilerOptions: {
      exactOptionalPropertyTypes: true,
      module: 'nodenext',
      noEmit: true,
      skipLibCheck: false,
      strict: true,
      types: ['node'],
    },
    files: ['consumer.mts'],
  })
  const setup = await Promise.allSettled([
    symlink(
      path.join(toolingRoot, 'node_modules/@types/node'),
      path.join(typesDirectory, 'node'),
      'junction',
    ),
    writeFile(path.join(directory, 'consumer.mts'), consumerSource),
    writeFile(configPath, config),
  ])
  throwRejectedResults(setup, 'Could not set up the package artifact test.')
  const checked = await spawn(
    process.execPath,
    [
      path.join(toolingRoot, 'node_modules/typescript/bin/tsc'),
      '-p',
      configPath,
    ],
    { stdio: 'pipe', stdioString: true, throws: false },
  )
  if (checked.code !== 0) {
    throw new Error(
      `Package declaration check failed in ${directory}: expected a valid NodeNext consumer, received compiler exit ${checked.code}. Fix the shipped declarations.\n${checked.stdout}${checked.stderr}`,
    )
  }
}

export async function checkPackedSdk(
  tarballPath: string,
  directory: string,
): Promise<void> {
  const packagePath = path.join(directory, 'node_modules/sdk-artifact')
  await mkdir(packagePath, { recursive: true })
  await spawn('tar', [
    '-xf',
    tarballPath,
    '-C',
    packagePath,
    '--strip-components=1',
  ])
  for (const entry of await readdir(packagePath, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) {
      continue
    }
    const filePath = path.join(entry.parentPath, entry.name)
    if ((await readFile(filePath)).includes(RETIRED_API_TOKEN)) {
      throw new Error(
        `Packed SDK file ${path.relative(packagePath, filePath)} contains the retired Socket API credential. Remove the credential from the published file.`,
      )
    }
  }
  const manifest = JSON.parse(
    await readFile(path.join(packagePath, 'package.json'), 'utf8'),
  ) as ArtifactManifest
  const targets = new Set([
    manifest.main,
    manifest.types,
    ...artifactExportTargets(manifest.exports),
  ])
  await Promise.all(
    Array.from(targets, target => access(path.join(packagePath, target))),
  )
  await checkArtifactDeclarations(directory, manifest)
}

export async function checkPackageArtifact(rootPath: string): Promise<void> {
  try {
    await access(path.join(rootPath, 'dist/index.d.mts'))
  } catch (cause) {
    throw new Error(
      `Package artifact check requires declarations in ${rootPath}: expected dist/index.d.mts before packing. Run pnpm run build first.`,
      { cause },
    )
  }
  const directory = await mkdtemp(
    path.join(os.tmpdir(), 'sdk-package-artifact-'),
  )
  try {
    await spawn(
      'pnpm',
      [
        'pack',
        '--config.ignore-scripts=true',
        '--config.offline=true',
        '--pack-destination',
        // On Windows pnpm can be a cmd shim. Expand the path as one quoted
        // argument even when the user profile or temp directory contains spaces.
        process.platform === 'win32' ? '"%SDK_PACK_DESTINATION%"' : directory,
      ],
      {
        cwd: rootPath,
        env: { ...process.env, SDK_PACK_DESTINATION: directory },
        shell: process.platform === 'win32',
      },
    )
    const tarballs = (await readdir(directory)).filter(name =>
      name.endsWith('.tgz'),
    )
    if (tarballs.length !== 1)
      throw new Error('Expected one SDK package tarball')
    const tarballPath = path.join(directory, tarballs[0]!)
    await checkPackedSdk(tarballPath, directory)
  } finally {
    await safeDelete(directory)
  }
}

async function main(): Promise<void> {
  await checkPackageArtifact(toolingRoot)
}

const SCRIPT_META: ScriptMeta = {
  describe:
    'checks packed SDK entry points and declaration imports after build',
  help: 'Usage: pnpm run check:package-artifact\n\nBuild the SDK first. Packs locally without lifecycle scripts or registry access, then type-checks every public declaration entry.',
  json: 'result',
}

if (isMainModule(import.meta.url)) {
  runMain(main, SCRIPT_META)
}
