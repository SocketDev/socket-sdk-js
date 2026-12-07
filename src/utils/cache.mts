/**
 * @file In-memory caching for quota metadata and SDK responses.
 */
const MAX_CACHE_ENTRIES = 500

export function once<T>(read: () => T): () => T {
  let result: { value: T } | undefined
  return () => {
    result ??= { value: read() }
    return result.value
  }
}

export function memoize<Args extends unknown[], Result>(
  compute: (...args: Args) => Result,
  _options?: { name?: string },
): (...args: Args) => Result {
  const cache = new Map<string, Result>()
  return (...args) => {
    const key = JSON.stringify(args)
    if (cache.has(key)) return cache.get(key)!
    const value = compute(...args)
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const first = cache.keys().next()
      if (!first.done) cache.delete(first.value)
    }
    cache.set(key, value)
    return value
  }
}

export interface TtlCache {
  getOrFetch<T>(key: string, fetch: () => Promise<T>): Promise<T>
}

export function createTtlCache({ ttl }: { ttl: number }): TtlCache {
  const entries = new Map<string, { expiresAt: number; value: unknown }>()
  const pending = new Map<string, Promise<unknown>>()
  return {
    async getOrFetch<T>(key: string, fetch: () => Promise<T>): Promise<T> {
      // All entries share one TTL and are inserted in completion order.
      const now = Date.now()
      for (const [cachedKey, entry] of entries) {
        if (entry.expiresAt > now) break
        entries.delete(cachedKey)
      }
      const current = entries.get(key)
      if (current) return current.value as T
      const existing = pending.get(key)
      if (existing) return (await existing) as T
      const request = fetch()
      pending.set(key, request)
      try {
        const value = await request
        if (entries.size >= MAX_CACHE_ENTRIES) {
          entries.delete(entries.keys().next().value!)
        }
        entries.set(key, { expiresAt: Date.now() + ttl, value })
        return value
      } finally {
        pending.delete(key)
      }
    },
  }
}
