import { expect, it, vi } from 'vitest'
import { createTtlCache, memoize } from '../../../src/utils/cache.mts'

it('evicts the oldest memoized key at capacity', () => {
  const compute = vi.fn((n: number) => n)
  const get = memoize(compute)
  for (let i = 0; i < 501; i += 1) get(i)
  expect(get(500)).toBe(500)
  expect(compute).toHaveBeenCalledTimes(501)
  expect(get(0)).toBe(0)
  expect(compute).toHaveBeenCalledTimes(502)
})
it('shares an in-flight lookup and retries after rejection', async () => {
  const cache = createTtlCache({ ttl: 1000 })
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(42)
  const first = cache.getOrFetch('key', load)
  const second = cache.getOrFetch('key', load)
  expect(await Promise.allSettled([first, second])).toEqual(
    Array(2).fill({ status: 'rejected', reason: new Error('offline') }),
  )
  expect(await cache.getOrFetch('key', load)).toBe(42)
  expect(load).toHaveBeenCalledTimes(2)
})

it('bounds distinct TTL keys while retaining recent results', async () => {
  const cache = createTtlCache({ ttl: 60_000 })
  for (let i = 0; i <= 500; i += 1) {
    await cache.getOrFetch(String(i), async () => i)
  }
  const reload = vi.fn(async () => -1)
  expect(await cache.getOrFetch('500', reload)).toBe(500)
  expect(await cache.getOrFetch('0', reload)).toBe(-1)
  expect(reload).toHaveBeenCalledTimes(1)
})

it('removes expired entries before running a refresh that can fail', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(10)
  try {
    const cache = createTtlCache({ ttl: 10 })
    await cache.getOrFetch('key', async () => 'old')
    clock.mockReturnValue(20)
    await expect(
      cache.getOrFetch('key', async () => {
        throw new Error('offline')
      }),
    ).rejects.toThrow('offline')
    clock.mockReturnValue(15)
    expect(await cache.getOrFetch('key', async () => 'fresh')).toBe('fresh')
  } finally {
    clock.mockRestore()
  }
})
