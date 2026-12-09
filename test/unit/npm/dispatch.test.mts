import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { expect, it } from 'vitest'
it('runs the default verification job with read-only permissions', () => {
  const workflow = parse(
    readFileSync(
      new URL('../../../.github/workflows/publish-npm.yml', import.meta.url),
      'utf8',
    ),
  )
  expect(workflow.on.workflow_dispatch.inputs['dry-run'].default).toBe(true)
  const inputs = workflow.on.workflow_dispatch.inputs
  expect(inputs.mode.default).toBe('publish')
  expect(inputs.mode.options).toEqual(['publish', 'release-pr'])
  expect(workflow.jobs['preview-release-pr'].if).toContain(
    "inputs.mode == 'release-pr'",
  )
  expect(workflow.jobs['preview-release-pr'].permissions).toEqual({
    contents: 'read',
    'pull-requests': 'read',
  })
  expect(
    workflow.jobs.publish.steps.find(
      (step: { name?: string }) =>
        step.name === 'Stage package with npm provenance',
    ).if,
  ).toContain("inputs.mode == 'publish'")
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
