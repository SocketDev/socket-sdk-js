import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { expect, it } from 'vitest'
import { isPublishRequested } from '../../../scripts/npm/dispatch.mts'

it('requires an explicit publish request', () => {
  expect(isPublishRequested([])).toBe(false)
  expect(isPublishRequested(['--publish'])).toBe(true)
  expect(() => isPublishRequested(['--pubish'])).toThrow()
})

it('runs the default verification job with read-only permissions', () => {
  const workflow = parse(
    readFileSync(
      new URL('../../../.github/workflows/publish-npm.yml', import.meta.url),
      'utf8',
    ),
  )
  expect(workflow.on.workflow_dispatch.inputs['dry-run'].default).toBe(true)
  expect(workflow.permissions).toEqual({ contents: 'read' })
  const dryRun = workflow.jobs['dry-run']
  expect(dryRun.if).toContain('inputs.dry-run')
  expect(dryRun.permissions).toBeUndefined()
  expect(dryRun.environment).toBeUndefined()
  expect(dryRun.steps).toContainEqual({
    run: 'pnpm run check:package-artifact',
  })
  expect(workflow.jobs.publish.if).toContain('inputs.dry-run == false')
})
