/**
 * @file Merged asynchronous generators close pending readers on failure.
 */

import { describe, expect, it } from 'vitest'

import { promiseWithResolvers } from '../../../src/utils.mts'
import {
  createGeneratorCompletionQueue,
  mergeAsyncGenerators,
} from '../../../src/utils/async-generators.mts'

describe('PURL batch pool', () => {
  it('propagates a generator failure and closes another suspended generator', async () => {
    const failure = new Error('example failure')
    const suspended = promiseWithResolvers<void>()
    let cleaned = false
    async function* waiting(): AsyncGenerator<string> {
      try {
        await suspended.promise
        yield 'example item'
      } finally {
        cleaned = true
      }
    }
    async function* failing(): AsyncGenerator<string> {
      yield await Promise.reject(failure)
    }
    const iterator = mergeAsyncGenerators([waiting, failing], 2, () =>
      suspended.resolve(),
    )
    await expect(iterator.next()).rejects.toBe(failure)
    expect(cleaned).toBe(true)
  })
})

it('retains generator completions that arrive before the consumer is ready', async () => {
  async function* source() {
    yield 'ready'
  }
  const iterator = source()
  const queue = createGeneratorCompletionQueue<string>()
  queue.add(iterator)
  await new Promise<void>(resolve => setImmediate(resolve))
  expect(await queue.take()).toEqual({
    generator: iterator,
    result: { done: false, value: 'ready' },
  })
  await iterator.return(undefined)
})
it('retains a generator error until the consumer asks for it', async () => {
  const failure = new Error('source closed')
  async function* source() {
    yield await Promise.reject(failure)
  }
  const queue = createGeneratorCompletionQueue<string>()
  queue.add(source())
  await new Promise<void>(resolve => setImmediate(resolve))
  await expect(queue.take()).rejects.toBe(failure)
})
