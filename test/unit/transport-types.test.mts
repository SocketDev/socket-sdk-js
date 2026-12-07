/**
 * @file Published Socket SDK transport types match the bundled transport.
 */
import { expectTypeOf, it } from 'vitest'

import type {
  SocketPatchClient,
  SocketPublicMalwareClient,
  SocketPurlClient,
  SocketSdkOptions,
} from '../../src/index.mts'
import type { httpRequest as browserRequest } from '../../src/transport/request-browser.mts'
import type { httpRequest as nodeRequest } from '../../src/transport/request.mts'
import type { SocketSdkHttpResponse } from '../../src/types/http.mts'
import type { RemapSdkType, SocketSdkJsonValue } from '../../src/types/util.mts'

it('preserves the public transport response shape in both builds', () => {
  expectTypeOf<
    Awaited<ReturnType<typeof nodeRequest>>
  >().toEqualTypeOf<SocketSdkHttpResponse>()
  expectTypeOf<
    Awaited<ReturnType<typeof browserRequest>>
  >().toEqualTypeOf<SocketSdkHttpResponse>()
  expectTypeOf<ReturnType<SocketSdkHttpResponse['json']>>().toBeUnknown()
})

it('allows nested JSON but excludes undefined values', () => {
  expectTypeOf<{
    name: string
    list: Array<number | null>
  }>().toExtend<SocketSdkJsonValue>()
  expectTypeOf<undefined>().not.toExtend<SocketSdkJsonValue>()
})

it('preserves optional properties when remapping SDK types', () => {
  type Fields = { name: string; revision?: number | undefined }
  expectTypeOf<RemapSdkType<Fields>>().toEqualTypeOf<Fields>()
})

it('exposes both Node agents on each standalone client', () => {
  type Options = NonNullable<
    ConstructorParameters<
      | typeof SocketPatchClient
      | typeof SocketPublicMalwareClient
      | typeof SocketPurlClient
    >[0]
  >
  type Agents = 'httpAgent' | 'httpsAgent'
  expectTypeOf<Pick<Options, Agents>>().toEqualTypeOf<
    Pick<SocketSdkOptions, Agents>
  >()
})
