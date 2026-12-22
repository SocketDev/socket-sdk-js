# @socketsecurity/sdk

[![Socket Badge](https://badge.socket.dev/npm/package/@socketsecurity/sdk)](https://socket.dev/npm/package/@socketsecurity/sdk) <!-- coverage-badge:start --><picture><img src="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/coverage.svg?v=66258ab9f3b4" height="20" alt="Coverage" /></picture><!-- coverage-badge:end -->

[![Follow @SocketSecurity](https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/badge-follow-x.svg)](https://twitter.com/SocketSecurity)
[![Follow @socket.dev on Bluesky](https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/badge-follow-bluesky.svg)](https://bsky.app/profile/socket.dev)

Use this SDK to call Socket. Look up a package. See if it has risks.

## Install

Use Node.js 18.20.8 or later.

```sh
pnpm add @socketsecurity/sdk
```

## Make your first call

```typescript
import { SocketSdk } from '@socketsecurity/sdk'

const client = new SocketSdk('your-api-token')
const result = await client.batchPackageFetch({
  components: [{ purl: 'pkg:npm/react@18.2.0' }],
})
if (result.success) {
  console.log(result.data)
} else {
  console.error(result.error)
}
```

The client uses Basic auth by default. Set `authScheme: 'bearer'` for a Bearer token.

Call `getAbortController().abort()` when your app shuts down. The shared signal stays off. Give a client its own `signal` to stop just its calls.

## Guides

- [SDK basics](./docs/concepts.md)
- [API reference](./docs/api.md)
- [API clients](./docs/api/api-clients.md)
- [Quota](./docs/quota-management.md)
- [Older API calls](./docs/unsupported.md)
- [Contributing](./CONTRIBUTING.md)

## License

MIT

<div align="center">
  <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/socket-combomark-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/socket-combomark-light.svg">
      <img width="320" height="91" alt="Socket" src="https://raw.githubusercontent.com/SocketDev/socket-sdk-js/v4.6.1/assets/socket-combomark-light.svg">
  </picture>
</div>
