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
    name: 'Pack and verify the release tarball',
    run: 'node scripts/npm/publish.mts --pack',
  })
  expect(workflow.jobs.publish.if).toContain('inputs.dry-run == false')
})

it('verifies the selected preparation before reserving its tag and staging the same file', () => {
  const workflow = parse(
    readFileSync(
      new URL('../../../.github/workflows/publish-npm.yml', import.meta.url),
      'utf8',
    ),
  )
  const steps = workflow.jobs.publish.steps
  const index = (name: string) =>
    steps.findIndex((step: { name?: string }) => step.name === name)
  const checkout = index('Check out the verified release preparation')
  const pack = index('Pack and verify the release tarball')
  const reserve = index('Reserve the immutable version tag')
  const stage = index('Stage package with npm provenance')
  expect(checkout).toBeGreaterThan(-1)
  expect(pack).toBeGreaterThan(checkout)
  expect(reserve).toBeGreaterThan(pack)
  expect(stage).toBeGreaterThan(reserve)
  expect(steps[checkout].env.SOURCE_SHA).toEqual(steps[reserve].env.SOURCE_SHA)
  expect(steps[reserve].run).toContain('gh api --method POST')
  expect(steps[stage].env.VERIFIED_TARBALL).toBe(
    '${{ steps.pack.outputs.tarball }}',
  )
})
