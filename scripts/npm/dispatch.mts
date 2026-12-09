import { parseArgs } from 'node:util'
import { spawnSync } from 'node:child_process'
import { isMainModule, runMain } from '../cli.mts'

function capture(args: string[]): string {
  const result = spawnSync('gh', args, { encoding: 'utf8' })
  if (result.status !== 0)
    throw new Error(`gh ${args.join(' ')} failed: ${result.stderr ?? ''}`)
  return result.stdout.trim()
}

export function isPublishRequested(args: string[]): boolean {
  return (
    parseArgs({ args, options: { publish: { type: 'boolean' } } }).values
      .publish === true
  )
}

export function dispatchNpmPublish(): void {
  const publish = isPublishRequested(process.argv.slice(2))
  const repository = capture([
    'repo',
    'view',
    '--json',
    'nameWithOwner',
    '--jq',
    '.nameWithOwner',
  ])
  const branch = capture([
    'repo',
    'view',
    '--json',
    'defaultBranchRef',
    '--jq',
    '.defaultBranchRef.name',
  ])
  const result = spawnSync(
    'gh',
    [
      'workflow',
      'run',
      'publish-npm.yml',
      '--repo',
      repository,
      '--ref',
      branch,
      '-f',
      `dry-run=${!publish}`,
    ],
    { stdio: 'inherit' },
  )
  if (result.status !== 0) process.exitCode = result.status ?? 1
  else
    process.stdout.write(
      publish
        ? `Dispatched release preparation or staging from ${branch}. See the Actions run for the next step.\n`
        : `Dispatched package verification from ${branch}. To prepare or stage a release, run pnpm run publish:npm --publish.\n`,
    )
}

if (isMainModule(import.meta.url))
  runMain(dispatchNpmPublish, {
    describe: 'Prepares or stages an npm release through GitHub Actions.',
    help: 'Usage: pnpm run publish:npm [--publish]',
  })
