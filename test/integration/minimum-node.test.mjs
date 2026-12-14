import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { test } from 'node:test'
import {
  SocketSdk,
  SocketPublicMalwareClient,
  fetchRawBytes,
} from '@socketsecurity/sdk'
import { FILTER_WASM } from '../common/malware-filter.mjs'

test('loads the built SDK and verifies blob and filter downloads', async () => {
  const digest = createHash('sha256').update(FILTER_WASM).digest()
  const hash = 'Q' + digest.toString('base64url')
  const server = createServer((_request, response) => {
    response.setHeader('etag', '"' + digest.toString('hex') + '"')
    response.end(FILTER_WASM)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/`
    assert.equal(typeof SocketSdk, 'function')
    assert.deepEqual(
      (await fetchRawBytes(hash, { baseUrl })).bytes,
      FILTER_WASM,
    )
    const filter = await new SocketPublicMalwareClient({ baseUrl }).loadFilter()
    assert.equal(filter.success, true)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})
