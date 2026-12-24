/**
 * @file Tests for multi-part upload operations (dependencies snapshot, full
 *   scan).
 */
import {
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import * as path from 'node:path'

import nock from 'nock'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SocketSdk } from '../../src/index.mts'
import { validateFiles } from '../../src/utils/file-paths.mts'
import {
  captureRequestHeaders,
  setupNockEnvironment,
} from '../utils/environment.mts'
import { NO_RETRY_CONFIG } from '../utils/fast-test-config.mts'

import type { IncomingHttpHeaders } from 'node:http'
import { safeDelete } from '../../scripts/utils/files.mts'

function decodeMultipartBody(body: string): string {
  return body.includes('Content-Disposition')
    ? body
    : Buffer.from(body, 'hex').toString('utf8')
}

describe('SocketSdk - Batch Operations', () => {
  describe('Multi-part Upload', () => {
    setupNockEnvironment()

    let tempDir: string
    let packageJsonPath: string
    let packageLockPath: string

    beforeEach(() => {
      // Create a temporary directory for test files
      tempDir = mkdtempSync(path.join(os.tmpdir(), 'socket-sdk-test-'))

      // Create test manifest files
      packageJsonPath = path.join(tempDir, 'package.json')
      packageLockPath = path.join(tempDir, 'package-lock.json')

      writeFileSync(
        packageJsonPath,
        JSON.stringify(
          {
            name: 'test-project',
            version: '1.0.0',
            dependencies: {
              express: '^4.18.0',
              lodash: '^4.17.21',
            },
          },
          null,
          2,
        ),
      )

      writeFileSync(
        packageLockPath,
        JSON.stringify(
          {
            name: 'test-project',
            version: '1.0.0',
            lockfileVersion: 2,
            requires: true,
            packages: {
              '': {
                name: 'test-project',
                version: '1.0.0',
                dependencies: {
                  express: '^4.18.0',
                  lodash: '^4.17.21',
                },
              },
            },
          },
          null,
          2,
        ),
      )
    })

    afterEach(async () => {
      // Clean up temporary files
      if (tempDir) {
        await safeDelete(tempDir)
      }
    })

    it('should upload files with createDependenciesSnapshot', async () => {
      let capturedHeaders: IncomingHttpHeaders = {}

      const scope1 = nock('https://api.socket.dev')
      scope1.on('request', req => {
        capturedHeaders = captureRequestHeaders(req)
      })
      scope1.post('/v0/dependencies/upload').reply(200, {
        id: 'snapshot-123',
        status: 'complete',
        files: ['package.json', 'package-lock.json'],
      })

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.createDependenciesSnapshot(
        [packageJsonPath, packageLockPath],
        { pathsRelativeTo: tempDir },
      )

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data['id']).toBe('snapshot-123')
        expect(res.data['files']).toContain('package.json')
        expect(res.data['files']).toContain('package-lock.json')
      }

      // Verify multipart headers
      expect(capturedHeaders['content-type']).toBeDefined()
      const contentType = Array.isArray(capturedHeaders['content-type'])
        ? capturedHeaders['content-type'][0]
        : capturedHeaders['content-type']
      expect(contentType).toContain('multipart/form-data')
      expect(contentType).toContain('boundary=')
    })

    it('should upload files with createFullScan', async () => {
      let capturedHeaders: IncomingHttpHeaders = {}

      const scope2 = nock('https://api.socket.dev')
      scope2.on('request', req => {
        capturedHeaders = captureRequestHeaders(req)
      })
      scope2
        .post('/v0/orgs/test-org/full-scans')
        .query({ repo: 'test-repo' })
        .reply(200, {
          id: 'org-scan-456',
          organization_slug: 'test-org',
          status: 'complete',
          files: ['package.json', 'package-lock.json'],
        })

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.createFullScan(
        'test-org',
        [packageJsonPath, packageLockPath],
        { pathsRelativeTo: tempDir, repo: 'test-repo' },
      )

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data.id).toBe('org-scan-456')
        expect(res.data.organization_slug).toBe('test-org')
      }

      // Verify multipart headers
      const contentType = Array.isArray(capturedHeaders['content-type'])
        ? capturedHeaders['content-type'][0]
        : capturedHeaders['content-type']
      expect(contentType).toContain('multipart/form-data')
      expect(contentType).toContain('boundary=')
    })

    it('should not upload a symlinked manifest that resolves outside the base', async () => {
      const projectDir = path.join(tempDir, 'project')
      mkdirSync(projectDir)
      const outsideFile = path.join(tempDir, 'outside-secret.txt')
      writeFileSync(outsideFile, 'OUTSIDE-FILE-CONTENT')
      writeFileSync(path.join(projectDir, 'real-lock.json'), 'INSIDE-LOCK')
      const outsideLink = path.join(projectDir, 'package.json')
      const insideLink = path.join(projectDir, 'package-lock.json')
      symlinkSync(outsideFile, outsideLink)
      symlinkSync(path.join(projectDir, 'real-lock.json'), insideLink)

      let body = ''
      nock('https://api.socket.dev')
        .post('/v0/orgs/test-org/full-scans', requestBody => {
          body =
            typeof requestBody === 'string'
              ? requestBody
              : JSON.stringify(requestBody)
          return true
        })
        .query({ repo: 'test-repo' })
        .reply(200, { id: 'org-scan-symlink' })

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.createFullScan(
        'test-org',
        [outsideLink, insideLink],
        { pathsRelativeTo: projectDir, repo: 'test-repo' },
      )

      expect(res.success).toBe(true)
      const decoded = decodeMultipartBody(body)
      expect(decoded).toContain('INSIDE-LOCK')
      expect(decoded).not.toContain('OUTSIDE-FILE-CONTENT')
    })

    it('reads the checked link target even if the link changes before the upload', async () => {
      const base = path.join(tempDir, 'project')
      mkdirSync(base)
      const link = path.join(base, 'package.json')
      const target = path.join(base, 'manifest.json')
      writeFileSync(target, 'ORIGINAL-TARGET')
      symlinkSync(target, link)
      const client = new SocketSdk('test-token', {
        ...NO_RETRY_CONFIG,
        onFileValidation: () => {
          unlinkSync(link)
          symlinkSync(packageJsonPath, link)
          return { shouldContinue: true }
        },
      })
      let body = ''
      nock('https://api.socket.dev')
        .post('/v0/dependencies/upload', data => {
          body = String(data)
          return true
        })
        .reply(200, { id: 'snapshot-link' })
      const result = await client.createDependenciesSnapshot(
        ['package.json', 'missing.json'],
        {
          pathsRelativeTo: base,
        },
      )
      expect(result.success).toBe(true)
      const decoded = decodeMultipartBody(body)
      expect(decoded).toContain('filename="package.json"')
      expect(decoded).toContain('ORIGINAL-TARGET')
    })

    it('keeps a linked project root and an explicitly supplied external file', async () => {
      const base = path.join(tempDir, 'project')
      const alias = path.join(tempDir, 'alias')
      mkdirSync(base)
      symlinkSync(base, alias, 'junction')
      writeFileSync(path.join(base, 'inside.json'), 'INSIDE-ROOT')
      let body = ''
      nock('https://api.socket.dev')
        .post('/v0/orgs/test-org/upload-manifest-files', data => {
          body = String(data)
          return true
        })
        .reply(200, { id: 'manifest-link' })
      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const result = await client.uploadManifestFiles(
        'test-org',
        ['inside.json', packageJsonPath],
        { pathsRelativeTo: alias },
      )
      expect(result.success).toBe(true)
      const decoded = decodeMultipartBody(body)
      expect(decoded).toContain('INSIDE-ROOT')
      expect(decoded).toContain('test-project')
    })

    it('checks linked files and directories through either name of a project', () => {
      const project = path.join(tempDir, 'project')
      const alias = path.join(tempDir, 'alias')
      mkdirSync(project)
      symlinkSync(project, alias, 'junction')
      symlinkSync(packageJsonPath, path.join(project, 'linked.json'))
      symlinkSync(tempDir, path.join(project, 'parent'), 'junction')
      for (const [base, input] of [
        [project, alias],
        [alias, project],
      ] as const) {
        const links = [
          path.join(input, 'linked.json'),
          path.join(input, 'parent', 'package.json'),
        ]
        const result = validateFiles([...links, packageJsonPath], base)
        expect(result.invalidPaths).toEqual(links)
        expect(result.validPaths).toEqual([packageJsonPath])
      }
    })

    it('rejects an outside directory link for every manifest upload', async () => {
      const base = path.join(tempDir, 'project')
      mkdirSync(base)
      symlinkSync(tempDir, path.join(base, 'parent'), 'junction')
      const files = ['parent/package.json']
      const options = { pathsRelativeTo: base }
      const client = new SocketSdk('test-token', {
        ...NO_RETRY_CONFIG,
        onFileValidation: () => ({ shouldContinue: true }),
      })
      const results = await Promise.all([
        client.createDependenciesSnapshot(files, options),
        client.createFullScan('org', files, { ...options, repo: 'repo' }),
        client.createOrgRepoDiff('org', 'repo', files, options),
        client.uploadManifestFiles('org', files, options),
      ])
      for (const result of results) {
        expect(result).toMatchObject({ success: false, status: 400 })
      }
    })

    it('should upload files with createFullScan with workspace option', async () => {
      nock('https://api.socket.dev')
        .post('/v0/orgs/test-org/full-scans')
        .query({ repo: 'test-repo', workspace: 'my-workspace' })
        .reply(200, {
          id: 'org-scan-789',
          organization_slug: 'test-org',
          status: 'complete',
          workspace: 'my-workspace',
        })

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)
      const res = await client.createFullScan(
        'test-org',
        [packageJsonPath, packageLockPath],
        {
          pathsRelativeTo: tempDir,
          repo: 'test-repo',
          workspace: 'my-workspace',
        },
      )

      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data.id).toBe('org-scan-789')
      }
    })

    it('should handle connection interruption during upload', async () => {
      nock('https://api.socket.dev')
        .post('/v0/dependencies/upload')
        .replyWithError(new Error('socket hang up'))

      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)

      await expect(
        client.createDependenciesSnapshot([packageJsonPath], {
          pathsRelativeTo: tempDir,
        }),
      ).rejects.toThrow()
    })

    it('should handle non-existent file paths', async () => {
      const nonExistentPath = path.join(tempDir, 'non-existent.json')

      // The SDK validates files and returns an error result for unreadable files
      const client = new SocketSdk('test-token', NO_RETRY_CONFIG)

      const res = await client.createDependenciesSnapshot([nonExistentPath], {
        pathsRelativeTo: tempDir,
      })

      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error).toBe('No readable manifest files found')
        expect(res.status).toBe(400)
      }
    })
  })
})
