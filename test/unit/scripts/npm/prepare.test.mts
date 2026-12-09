import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'

import {
  requireOutput,
  runNpmReleasePreparation,
} from '../../../../scripts/npm/prepare.mts'

it('selects the version change when another commit follows the preparation', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'sdk-release-history-'))
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.org',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()
  try {
    git('init', '-q')
    for (const version of ['4.3.0', '4.4.0']) {
      writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ version }))
      git('add', 'package.json')
      git('commit', '-qm', version)
    }
    const preparation = git('rev-parse', 'HEAD')
    git('commit', '--allow-empty', '-qm', 'later change')
    const moduleUrl = new URL(
      '../../../../scripts/npm/prepare.mts',
      import.meta.url,
    )
    const selected = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import {resolveVersionFlipAnchor} from ${JSON.stringify(moduleUrl.href)}; console.log(resolveVersionFlipAnchor('4.4.0'))`,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()
    expect(selected).toBe(preparation)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it('rejects preparation outside the first GitHub Actions attempt', async () => {
  await expect(runNpmReleasePreparation({})).rejects.toThrow('first attempt')
  await expect(
    runNpmReleasePreparation({
      GITHUB_ACTIONS: 'true',
      GITHUB_RUN_ATTEMPT: '2',
    }),
  ).rejects.toThrow('first attempt')
})

it('requires an explicit supported release mode', async () => {
  await expect(
    runNpmReleasePreparation({
      GITHUB_ACTIONS: 'true',
      GITHUB_RUN_ATTEMPT: '1',
      DRY_RUN: 'false',
    }),
  ).rejects.toThrow('explicit release mode')
})

it('appends values to the GitHub Actions output file', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'sdk-release-output-'))
  try {
    const output = path.join(cwd, 'output')
    requireOutput(output, 'version', '4.4.0')
    requireOutput(output, 'should-stage', 'true')
    expect(readFileSync(output, 'utf8')).toBe(
      'version=4.4.0\nshould-stage=true\n',
    )
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
