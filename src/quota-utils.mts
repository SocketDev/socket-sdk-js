/**
 * @file Quota utility functions for Socket SDK method cost lookup.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { memoize } from './utils/cache.mts'
import { once } from './utils/cache.mts'
import { ErrorCtor } from './utils/primitives.mts'

import type { SocketSdkOperations } from './types/core.mts'
import type { ApiMethodName, QuotaCost } from './types/keys.mts'

export interface ApiRequirement {
  quota: number
  permissions: string[]
}

export interface Requirements {
  api: Record<ApiMethodName, ApiRequirement>
}

/**
 * Load api-method-quota-and-permissions.json data with caching. Internal
 * function for lazy loading quota requirements. Uses once() memoization to
 * ensure file is only read once.
 */
const loadRequirements = once((): Requirements => {
  try {
    // Resolve path relative to this module file location.
    // When compiled, __dirname will point to dist/ directory.
    // In source, __dirname points to src/ directory.
    // api-method-quota-and-permissions.json is in the data directory at the project root.
    const requirementsPath = path.join(
      __dirname,
      '..',
      'data',
      'api-method-quota-and-permissions.json',
    )

    // Check if the requirements file exists before attempting to read.
    /* c8 ignore next 3 - Error path tested in isolation but memoization prevents coverage in main test run */
    if (!existsSync(requirementsPath)) {
      throw new ErrorCtor(`Requirements file not found at: ${requirementsPath}`)
    }

    const data = readFileSync(requirementsPath, 'utf8')
    return JSON.parse(data) as Requirements
  } catch (e) {
    /* c8 ignore next 2 - Error wrapping tested in isolation but memoization prevents coverage in main test run */
    throw new ErrorCtor('Failed to load SDK method requirements', { cause: e })
  }
})

/**
 * Calculate total quota cost for multiple SDK method calls. Returns sum of
 * quota units for all specified methods.
 */
export function calculateTotalQuotaCost(
  methodNames: Array<SocketSdkOperations | string>,
): number {
  return methodNames.reduce<number>((total, methodName) => {
    return total + getQuotaCost(methodName)
  }, 0)
}

/**
 * Get all available SDK methods with their requirements. Returns complete
 * mapping of methods to quota and permissions. Creates a fresh deep copy each
 * time to prevent external mutations.
 */
export function getAllMethodRequirements(): Record<
  ApiMethodName,
  ApiRequirement
> {
  const reqs = loadRequirements()
  const result: Record<ApiMethodName, ApiRequirement> = {}

  const entries = Object.entries(reqs.api)
  for (let i = 0, { length } = entries; i < length; i += 1) {
    const entry = entries[i]!
    const methodName = entry[0]
    const requirement = entry[1]
    result[methodName] = {
      permissions: [...requirement.permissions],
      quota: requirement.quota,
    }
  }

  return result
}

function lookupMethodRequirement(methodName: string): ApiRequirement {
  const { api } = loadRequirements()
  if (!Object.hasOwn(api, methodName)) {
    throw new ErrorCtor(`Unknown SDK method: "${String(methodName)}"`)
  }
  return api[methodName]!
}

/**
 * Get quota cost and a fresh copy of the permissions for a SDK method.
 */
export function getMethodRequirements(
  methodName: SocketSdkOperations | string,
): ApiRequirement {
  const { permissions, quota } = lookupMethodRequirement(methodName)
  return { permissions: [...permissions], quota }
}

const findMethodsByPermissions = memoize((permissions: string[]): string[] => {
  const reqs = loadRequirements()

  return (
    Object.entries(reqs.api)
      .filter(([, requirement]) => {
        return permissions.some(permission =>
          requirement.permissions.includes(permission),
        )
      })
      .map(([methodName]) => methodName)
      // toSorted throws on Node <20 (engines floor 18.20.8); .map already
      // returns a fresh array so the in-place sort is safe.
      // oxlint-disable-next-line unicorn/no-array-sort -- fresh array
      .sort()
  )
})

/**
 * Get all methods that need any of the specified permissions.
 */
export function getMethodsByPermissions(permissions: string[]): string[] {
  return [...findMethodsByPermissions(permissions)]
}

const findMethodsByQuotaCost = memoize((quotaCost: number): string[] => {
  const reqs = loadRequirements()

  return (
    Object.entries(reqs.api)
      .filter(([, requirement]) => requirement.quota === quotaCost)
      .map(([methodName]) => methodName)
      // toSorted throws on Node <20 (engines floor 18.20.8); .map already
      // returns a fresh array so the in-place sort is safe.
      // oxlint-disable-next-line unicorn/no-array-sort -- fresh array
      .sort()
  )
})

/**
 * Get all methods that consume a specific quota amount.
 */
export function getMethodsByQuotaCost(quotaCost: number): string[] {
  return [...findMethodsByQuotaCost(quotaCost)]
}

/**
 * Get the number of quota units a SDK method consumes.
 */
export function getQuotaCost(methodName: SocketSdkOperations | string): number {
  return lookupMethodRequirement(methodName).quota
}

const loadQuotaUsageSummary = once((): Record<QuotaCost, ApiMethodName[]> => {
  const reqs = loadRequirements()
  const summary: Record<QuotaCost, ApiMethodName[]> = {}

  const entries = Object.entries(reqs.api)
  for (let i = 0, { length } = entries; i < length; i += 1) {
    const entry = entries[i]!
    const methodName = entry[0]
    const requirement = entry[1]
    const costKey = `${requirement.quota} units`

    if (!summary[costKey]) {
      summary[costKey] = []
    }

    summary[costKey].push(methodName)
  }

  // Sort methods within each cost level
  const keys = Object.keys(summary)
  for (let i = 0, { length } = keys; i < length; i += 1) {
    summary[keys[i]!]?.sort()
  }

  return summary
})

/**
 * Get quota usage summary grouped by cost.
 */
export function getQuotaUsageSummary(): Record<QuotaCost, ApiMethodName[]> {
  return structuredClone(loadQuotaUsageSummary())
}

/**
 * Get a fresh copy of the permissions needed to call a SDK method.
 */
export function getRequiredPermissions(
  methodName: SocketSdkOperations | string,
): string[] {
  return [...lookupMethodRequirement(methodName).permissions]
}

/**
 * Check if user has sufficient quota for method calls. Returns true if
 * available quota covers the total cost.
 */
export function hasQuotaForMethods(
  availableQuota: number,
  methodNames: Array<SocketSdkOperations | string>,
): boolean {
  const totalCost = calculateTotalQuotaCost(methodNames)
  return availableQuota >= totalCost
}
