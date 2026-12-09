# @socketsecurity/sdk

[![Socket Badge](https://badge.socket.dev/npm/package/@socketsecurity/sdk)](https://socket.dev/npm/package/@socketsecurity/sdk) <!-- coverage-badge:start --><picture><img src="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/coverage.svg?v=66258ab9f3b4" height="20" alt="Coverage" /></picture><!-- coverage-badge:end -->

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

JavaScript SDK for the [Socket.dev](https://socket.dev/) API - package scoring, quota management, batch lookups, dependency analysis.

`@socketsecurity/sdk` is the canonical JavaScript/TypeScript client for the Socket.dev API. It exists so any Node app - your build pipeline, your registry tooling, your custom security gate - can call Socket's package-scoring and analysis endpoints without hand-rolling auth, retries, and response shapes. The SDK is consumed by Socket's own CLI, MCP server, and third-party integrations.

## Install

```sh
pnpm add @socketsecurity/sdk
```

## Usage

<details>
<summary><b>Quickstart</b>: construct <code>SocketSdk</code> with <code>retries</code>, <code>retryDelay</code> and <code>timeout</code>, then call <code>getQuota</code>, <code>getScoreByNpmPackage</code>, and <code>batchPackageFetch</code></summary>

```typescript
import { SocketSdk } from '@socketsecurity/sdk'

const client = new SocketSdk('your-api-key', {
  retries: 3, // Retry failed requests up to 3 times
  retryDelay: 1000, // Start with 1s delay, exponential backoff
  timeout: 30000, // 30 second timeout
})

// Check your quota
const quota = await client.getQuota()
if (quota.success) {
  console.log(`Available quota: ${quota.data.quota} units`)
}

// Analyze a package
const result = await client.getScoreByNpmPackage('express', '4.18.0')
if (result.success) {
  console.log(`Dependency Score: ${result.data.depscore}`)
}

// Batch analyze multiple packages
const batchResult = await client.batchPackageFetch({
  components: [
    { purl: 'pkg:npm/express@4.18.0' },
    { purl: 'pkg:npm/react@18.0.0' },
  ],
})
```

</details>

Clients share a default abort signal. To cancel their pending requests during
shutdown, call `getAbortController().abort()` from your application's shutdown
handler. This also cancels future requests that use the same signal. Pass a
separate `signal` to `new SocketSdk(token, { signal })` for a client with an
independent lifetime.

## Development

<details>
<summary>Contributor commands</summary>

```sh
pnpm install
pnpm run build
pnpm test
pnpm run check
```

### Documentation

| Guide                                              | Description                                        |
| -------------------------------------------------- | -------------------------------------------------- |
| **[API Reference](./docs/api.md)**                 | Class methods, exported helpers, and types         |
| **[SDK Concepts](./docs/concepts.md)**             | Results, pagination, uploads, and runtime behavior |
| **[Quota Management](./docs/quota-management.md)** | Metadata-backed costs and quota helpers            |
| **[Unsupported endpoints](./docs/unsupported.md)** | Endpoints the SDK does not wrap                    |

</details>

## License

MIT

<div align="center">
  <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/socket-combomark-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/socket-combomark-light.svg">
      <img width="320" height="91" alt="Socket" src="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.4.0/assets/socket/socket-combomark-light.svg">
  </picture>
</div>
