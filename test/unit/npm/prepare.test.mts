import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'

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
      '../../../scripts/npm/prepare.mts',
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
