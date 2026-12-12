/**
 * @file Exercise the built Node SDK in a child process with real stdio.
 */
const { createServer } = require('node:http')

function run() {
  const { SocketSdk } = require('../../dist/index.js')
  const server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end('{"organizations":{},"note":"sample response payload"}')
  })
  server.listen(0, '127.0.0.1', async () => {
    try {
      const baseUrl = `http://127.0.0.1:${server.address().port}/v0/`
      const result = await new SocketSdk('test-token', {
        baseUrl,
      }).listOrganizations()
      if (!result.success || !result.data?.organizations) {
        throw new Error(JSON.stringify(result))
      }
      process.stdout.write('ok\n')
    } catch (error) {
      console.error(error)
      process.exitCode = 1
    } finally {
      server.close()
    }
  })
}

if (process.argv[2] === '--wait-for-stdin') {
  process.stdin.once('data', run)
} else {
  run()
}
