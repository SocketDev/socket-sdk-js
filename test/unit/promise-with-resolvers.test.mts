import { expect, it, vi } from 'vitest'
import { promiseWithResolvers } from '../../src/utils.mts'

vi.mock(import('../../src/utils/primitives.mts'), async original => ({
  ...(await original()),
  PromiseWithResolvers: undefined,
}))
it('settles the fallback promise using its exposed callbacks', async () => {
  const first = promiseWithResolvers<number>()
  first.resolve(7)
  await expect(first.promise).resolves.toBe(7)
  const second = promiseWithResolvers<number>()
  const error = new Error('cancel')
  second.reject(error)
  await expect(second.promise).rejects.toBe(error)
})
