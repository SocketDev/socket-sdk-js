# SDK basics

Use `SocketSdk` to call the Socket API from JavaScript or TypeScript.

## Creating a client

```typescript
import { SocketSdk } from '@socketsecurity/sdk'

const client = new SocketSdk('your-api-token')
```

The client uses Basic auth by default. For a Bearer token, set `authScheme: 'bearer'`.

| Option       | Default                      | What it does                                                                     |
| ------------ | ---------------------------- | -------------------------------------------------------------------------------- |
| `baseUrl`    | `https://api.socket.dev/v0/` | Sets the main API URL.                                                           |
| `timeout`    | 30,000 ms                    | Sets the request time limit. Use 5,000 to 300,000 ms.                            |
| `retries`    | 3                            | Sets how many times to try again.                                                |
| `retryDelay` | 1,000 ms                     | Sets the base wait before the first retry.                                       |
| `cache`      | `false`                      | Saves results from `getQuota` and `listOrganizations` in memory.                 |
| `cacheTtl`   | 5 minutes                    | Sets how long to keep saved results. Pass milliseconds or set a time per method. |
| `userAgent`  | SDK name and version         | Names your app in requests.                                                      |
| `hooks`      | None                         | Runs your code when the client sends a request or gets a response.               |
| `signal`     | Shared signal                | Lets you stop requests and retry waits.                                          |

## The result shape

Most methods give you a result. Check `success` before you read `data`.

```typescript
const quota = await client.getQuota()
if (quota.success) {
  console.log(quota.data.quota)
} else {
  console.error(quota.error)
}
```

A result has a `status` field. A failure can also have `cause` and `url`. Some methods use a fixed status, so check the method's return type if you need the exact HTTP status.

Some calls throw. For example, `getQuota` can throw if the server still returns a 5xx error after retries or if a network error stops the call. Use `try`/`catch` where your app needs to handle both kinds of failure.

## Pagination and streaming

List calls give you one page at a time. Use the page or cursor fields in the method's type to ask for more.

Streams give you results as they come in. Use `for await`. Package results can come back in a different order than the inputs.

```typescript
for await (const result of client.batchPackageStream({
  components: [{ purl: 'pkg:npm/react@18.2.0' }, { purl: 'pkg:npm/vue@3.3.4' }],
})) {
  if (!result.success) {
    console.error(result.error)
    continue
  }
  const record = result.data
  if ('_type' in record) {
    if (record._type === 'purlError') {
      console.error(record.value.inputPurl, record.value.error)
    } else if (record._type === 'summary') {
      console.log(`Resolved ${record.value.resolved} packages`)
    }
  } else {
    console.log(record.name, record.version)
  }
}
```

`batchPackageFetch` and `batchPackageStream` use the PURL API by default. Use the methods that end in `FromApi` to ask the main API to wait for data. Pass the options to the fetch call, or put them in `queryParams` for the stream.

```typescript
const pollingClient = new SocketSdk('your-api-token', { timeout: 30_000 })
const packages = { components: [{ purl: 'pkg:npm/react@18.2.0' }] }
const query = { poll: true, timeoutSec: 20 }

const result = await pollingClient.batchPackageFetchFromApi(packages, query)
const stream = pollingClient.batchPackageStreamFromApi(packages, {
  queryParams: query,
})
```

`timeout` uses milliseconds. `timeoutSec` uses seconds. Give the client time to get the reply after the server waits.

## File uploads

`createFullScan`, `createDependenciesSnapshot`, and `uploadManifestFiles` take file paths. Pass full paths or set `pathsRelativeTo`. By default, paths start at the folder your app runs in.

The SDK warns about files it cannot read and sends the files it can read. If it can read none, the call returns a failure with status `400`.

Set `onFileValidation` to choose what to do when a file cannot be read. It can be async. Use `context.operation` to see which call is running. For org calls, `context.orgSlug` gives the org name used in the URL.

```typescript
const strictClient = new SocketSdk('your-api-token', {
  onFileValidation: (_validPaths, invalidPaths) => ({
    shouldContinue: false,
    errorMessage: `Could not read ${invalidPaths.length} file(s)`,
  }),
})
```

## Quota costs

Look up a call's cost with `getQuotaCost`. See [Quota](./quota-management.md) for examples.

## Escape hatches

Use `getApi` to send a GET under `baseUrl`. It gives you the HTTP response by default. Set `responseType` to `json` or `text` to read the body.

Use `sendApi` to send JSON with POST or PUT. It reads the reply as JSON.

Both calls throw by default. Set `throws: false` to get a result object.

```typescript
const reply = await client.getApi('quota', {
  responseType: 'json',
  throws: false,
})
```

## Errors and retries

| Status | What to check                                         |
| ------ | ----------------------------------------------------- |
| `400`  | Check the inputs you sent.                            |
| `401`  | Check your token.                                     |
| `403`  | Check the token's access and your org role.           |
| `404`  | Check the ID and whether you can see it.              |
| `413`  | Send fewer files or packages at a time.               |
| `429`  | The API got too many calls. Wait before trying again. |
| `5xx`  | The server had a problem.                             |

The SDK can retry network errors, `5xx` errors, and `429`. For `429`, it uses a valid `Retry-After` value if the server sends one. For other `4xx` errors, fix the call before you try again. Set `retries: 0` to turn retries off.

## Debug output

Set `SOCKET_DEBUG` to one or more names. Use a space or a comma between names. Logs go to stderr.

| Name       | What it shows                                      |
| ---------- | -------------------------------------------------- |
| `sdk`      | Status codes and SDK notes.                        |
| `perf`     | How long calls and JSON reads take.                |
| `heap`     | Memory use when the SDK loads.                     |
| `1` or `*` | All logs except `heap`. Name `heap` to turn it on. |
