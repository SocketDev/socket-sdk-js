/**
 * @file Shared inputs, validation, and rendering for Socket API contracts.
 */

import crypto from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { httpRequest } from '../src/transport/request.mts'
import { normalizePath } from '../src/utils/file-paths.mts'
import { format } from 'oxfmt'

import type { OpenAPI3 } from 'openapi-typescript'
import type { FormatConfig } from 'oxfmt'
import { safeDelete } from './utils/files.mts'
import { throwRejectedResults } from './utils/throw-rejected-results.mts'

export type OpenApiVersion = 'v0' | 'v1'

export interface OpenApiContract {
  version: OpenApiVersion
  url: string
  snapshot: string
  types: string
}

export const OPENAPI_CONTRACTS: readonly OpenApiContract[] = [
  {
    version: 'v0',
    url: 'https://api.socket.dev/v0/openapi',
    snapshot: 'openapi.json',
    types: 'types/api.d.ts',
  },
  {
    version: 'v1',
    url: 'https://api.socket.dev/v1/openapi',
    snapshot: 'openapi-v1.json',
    types: 'types/api-v1.d.ts',
  },
]

export const OPENAPI_STRICT_PATH = 'src/types/strict.mts'
export const OPENAPI_INDEX_PATH = 'src/index.mts'
export const OPENAPI_FORMAT_MAX_PASSES = 4

export const OPENAPI_ARTIFACT_PATHS: readonly string[] = [
  ...OPENAPI_CONTRACTS.flatMap(contract => [contract.snapshot, contract.types]),
  OPENAPI_STRICT_PATH,
  OPENAPI_INDEX_PATH,
]

export const OPENAPI_METHOD_ALIASES: Readonly<Record<string, string>> = {
  batchOrgPackageFetch: 'batchPackageFetchByOrg',
  createFullScan: 'CreateOrgFullScan',
  createOrgFullScanFromArchive: 'CreateOrgFullScanArchive',
  createRepository: 'createOrgRepo',
  deleteFullScan: 'deleteOrgFullScan',
  deleteRepository: 'deleteOrgRepo',
  getDiffScanGfm: 'GetDiffScanGfm',
  getFullScan: 'getOrgFullScan',
  getFullScanMetadata: 'getOrgFullScanMetadata',
  getIssuesByNpmPackage: 'getIssuesByNPMPackage',
  getOrgAlertFullScans: 'alertFullScans',
  getOrgAlertsList: 'alertsList',
  getRepository: 'getOrgRepo',
  getScoreByNpmPackage: 'getScoreByNPMPackage',
  listFullScans: 'getOrgFullScanList',
  listOrganizations: 'getOrganizations',
  listRepositories: 'getOrgRepoList',
  rescanFullScan: 'rescanOrgFullScan',
  streamFullScan: 'getOrgFullScan',
  updateRepository: 'updateOrgRepo',
}

export interface OpenApiInputOptions {
  rootPath: string
  offline?: boolean | undefined
  sources?: Partial<Record<OpenApiVersion, string | undefined>> | undefined
  download?: ((url: string) => Promise<unknown>) | undefined
}

export interface OpenApiInput {
  contract: OpenApiContract
  document: OpenAPI3
}

export interface OpenApiArtifact {
  filePath: string
  content: string
}

export function isOpenApiObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateOpenApiReferences(value: unknown): void {
  if (Array.isArray(value)) {
    for (let index = 0, { length } = value; index < length; index += 1) {
      validateOpenApiReferences(value[index])
    }
    return
  }
  if (!isOpenApiObject(value)) {
    return
  }
  const reference = value['$ref']
  if (typeof reference === 'string' && !reference.startsWith('#/')) {
    throw new Error(
      'Invalid OpenAPI reference: expected a local #/ reference. Bundle external schemas before generation.',
    )
  }
  const values = Object.values(value)
  for (let index = 0, { length } = values; index < length; index += 1) {
    validateOpenApiReferences(values[index])
  }
}

function validateOpenApiPaths(paths: Record<string, unknown>): void {
  const methods = new Set([
    'delete',
    'get',
    'head',
    'options',
    'patch',
    'post',
    'put',
    'trace',
  ])
  let operationCount = 0
  for (const [route, item] of Object.entries(paths)) {
    if (route.startsWith('x-')) {
      continue
    }
    if (!route.startsWith('/') || !isOpenApiObject(item)) {
      throw new Error(
        'Invalid OpenAPI path: expected a route and path object. Supply a complete API snapshot.',
      )
    }
    for (const [method, operation] of Object.entries(item)) {
      if (!methods.has(method)) {
        continue
      }
      if (
        !isOpenApiObject(operation) ||
        !isOpenApiObject(operation['responses']) ||
        Object.keys(operation['responses']).length === 0
      ) {
        throw new Error(
          `Invalid OpenAPI operation at ${method} ${route}: expected declared responses. Supply a complete API snapshot.`,
        )
      }
      operationCount += 1
    }
  }
  if (operationCount === 0) {
    throw new Error(
      'Invalid OpenAPI paths: expected at least one HTTP operation. Supply a complete API snapshot.',
    )
  }
}

function validateOpenApiDocumentShape(
  value: unknown,
): asserts value is Record<string, unknown> {
  if (
    !isOpenApiObject(value) ||
    typeof value['openapi'] !== 'string' ||
    !/^3\.\d+\.\d+$/.test(value['openapi']) ||
    !isOpenApiObject(value['info']) ||
    typeof value['info']['title'] !== 'string' ||
    typeof value['info']['version'] !== 'string' ||
    !isOpenApiObject(value['paths']) ||
    Object.keys(value['paths']).length === 0
  ) {
    throw new Error(
      'Invalid OpenAPI document: expected an OpenAPI 3 schema with info and nonempty paths. Supply a complete API snapshot.',
    )
  }
  validateOpenApiPaths(value['paths'])
}

export function normalizeOpenApiDocument(value: unknown): OpenAPI3 {
  validateOpenApiDocumentShape(value)
  validateOpenApiReferences(value)
  const document = JSON.parse(JSON.stringify(value)) as Record<string, unknown>
  const components = document['components']
  const schemas = isOpenApiObject(components)
    ? components['schemas']
    : undefined
  const purlError = isOpenApiObject(schemas)
    ? schemas['PurlErrorSchema']
    : undefined
  if (isOpenApiObject(purlError) && Array.isArray(purlError['required'])) {
    purlError['required'] = purlError['required'].filter(
      name => name !== 'retryable',
    )
  }
  return document as unknown as OpenAPI3
}

export async function readOpenApiInputs(
  options: OpenApiInputOptions,
): Promise<OpenApiInput[]> {
  const opts = { __proto__: null, ...options } as typeof options
  const download =
    opts.download ??
    (async (url: string) => {
      const response = await httpRequest(url, {
        maxResponseSize: 50 * 1024 * 1024,
      })
      if (!response.ok)
        throw new Error(`OpenAPI request failed (HTTP ${response.status})`)
      return response.json()
    })
  return Promise.all(
    OPENAPI_CONTRACTS.map(async contract => {
      const source = opts.sources?.[contract.version]
      const localPath =
        source ??
        (opts.offline ? path.join(opts.rootPath, contract.snapshot) : undefined)
      const value: unknown = localPath
        ? JSON.parse(await readFile(localPath, 'utf8'))
        : await download(contract.url)
      return {
        __proto__: null,
        contract,
        document: normalizeOpenApiDocument(value),
      }
    }),
  )
}

export async function formatOpenApiArtifact(
  filePath: string,
  content: string,
  rootPath: string,
): Promise<string> {
  const displayPath = normalizePath(path.relative(rootPath, filePath))
  const configPath = path.join(rootPath, '.config/oxfmtrc.json')
  const config = JSON.parse(await readFile(configPath, 'utf8')) as FormatConfig
  let formatted = content
  for (let pass = 0; pass < OPENAPI_FORMAT_MAX_PASSES; pass += 1) {
    const result = await format(displayPath, formatted, config)
    if (result.errors.length > 0) {
      const diagnostics = result.errors.flatMap(error => {
        const lines = error.codeframe
          ? error.codeframe.trim().split('\n')
          : [error.message, ...(error.helpMessage ? [error.helpMessage] : [])]
        return lines.map(line => `  ${line}`)
      })
      throw new Error(
        [
          'OpenAPI generation failed.',
          `  File: ${displayPath}`,
          '  Output contains syntax errors:',
          ...diagnostics,
          '  Repair the generator before writing artifacts.',
        ].join('\n'),
      )
    }
    if (result.code === formatted) {
      return formatted
    }
    formatted = result.code
  }
  throw new Error(
    [
      'OpenAPI generation failed.',
      `  File: ${displayPath}`,
      `  Formatting did not stabilize after ${OPENAPI_FORMAT_MAX_PASSES} passes.`,
    ].join('\n'),
  )
}

export async function findOpenApiDrift(
  artifacts: readonly OpenApiArtifact[],
): Promise<string[]> {
  const changed = await Promise.all(
    artifacts.map(async artifact => {
      try {
        const current = await readFile(artifact.filePath, 'utf8')
        return current === artifact.content ? undefined : artifact.filePath
      } catch (error) {
        if (!isOpenApiObject(error) || error['code'] !== 'ENOENT') {
          throw error
        }
        return artifact.filePath
      }
    }),
  )
  return changed.filter(filePath => filePath !== undefined)
}

export async function writeOpenApiArtifacts(
  artifacts: readonly OpenApiArtifact[],
): Promise<void> {
  const staged = artifacts.map(({ filePath, content }) => ({
    filePath,
    content,
    temporaryPath: `${filePath}.${crypto.randomUUID()}.openapi-tmp`,
  }))
  let next = 0
  try {
    const writes = await Promise.allSettled(
      staged.map(({ temporaryPath, content }) =>
        writeFile(temporaryPath, content, 'utf8'),
      ),
    )
    // Replace files in input order, including repeated destination paths.
    for (const { length } = staged; next < length; next += 1) {
      const write = writes[next]!
      if (write.status === 'rejected') {
        throw write.reason
      }
      const { filePath, temporaryPath } = staged[next]!
      await rename(temporaryPath, filePath)
    }
  } catch (error) {
    const cleanup = await Promise.allSettled(
      staged.slice(next).map(({ temporaryPath }) => safeDelete(temporaryPath)),
    )
    throwRejectedResults(
      [{ status: 'rejected', reason: error }, ...cleanup],
      cleanup.some(removal => removal.status === 'rejected')
        ? 'Could not write OpenAPI artifacts and clean up their temporary files.'
        : 'Could not write OpenAPI artifacts.',
    )
  }
}
