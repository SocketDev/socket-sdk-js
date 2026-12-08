import { expect, it } from 'vitest'
import { getSdkErrorBody } from '../../src/api-errors.mts'

it.each(['null', '3', '{}', '{"error":false}', '{"error":{"message":1}}'])(
  'ignores non-message JSON payload %s',
  body => {
    expect(getSdkErrorBody(body)).toBeUndefined()
  },
)
