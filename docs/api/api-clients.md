# API clients

Use `SocketSdk` for v0 and v1 org calls. See [OpenAPI types](./openapi-contracts.md) for the types you can import.

## Package checks for an org

Use `batchOrgPackageFetch` to get a list of records. Use `batchOrgPackageStream` to get one record at a time. Both take alert options and one `labels` string.

```typescript
for await (const result of sdk.batchOrgPackageStream(
  'example-org',
  { components: [{ purl: 'pkg:npm/example-package@1.0.0' }] },
  { queryParams: { alerts: true, purlErrors: true, labels: 'production' } },
)) {
  if (!result.success) throw new Error(result.error)
  const record = result.data
  if ('_type' in record) {
    if (record._type === 'purlError') throw new Error(record.value.error)
    continue
  }
  console.log(record.inputPurl, record.name)
}
```

Use `inputPurl` to match a reply to the PURL you sent. A PURL error can have a `retryable` field. A bad record or a cut-off stream can fail after some records arrive. Close a stream to stop its active requests.

### Policies, package versions, and fixes

- You can read or change alert policies and rules. Some writes take `dry_run` so you can see what they would do. For alert resolutions, `200` means preview and `201` means a row was made. The string `default` can name the built-in policy.
- Check `getOrgAlertPolicyMigrationStatus` before you use old policy writes. The API can block them with `409`. The status call needs `alert-policy:list`. To preview how old triage entries map to new ones, use `translateOrgAlertPolicyMigrationTriage`. It needs one of `triage:alerts-update`, `alert-policy:read`, or `alert-resolution:create`.
- `getOrgPurlVersions` keeps the order from the API. `publishedAt` and `prerelease` can be null. Pass a whole number above zero for `limit`.
- `getOrgFixes` takes one of `repo_slug`, `full_scan_id`, or `tar_hash`. It can also take `autofix_run_id` and `include_all_detected_ghsas`. Check each fix's state before you use it.

## Public clients

These clients use their own settings. They do not use credentials from `SocketSdk` or send automatic telemetry.

| Client                      | Default host             | Token                                                                   |
| --------------------------- | ------------------------ | ----------------------------------------------------------------------- |
| `SocketPurlClient`          | `purl-api.socket.dev`    | Optional for public calls. Org calls need `apiToken` or `authProvider`. |
| `SocketPatchClient`         | `patches-api.socket.dev` | Public calls.                                                           |
| `SocketPublicMalwareClient` | `purl-api.socket.dev`    | Public calls only.                                                      |

### PURL client

Use `SocketPurlClient` to look up packages one at a time, in a batch, or as a stream. See `PublicPurlQuery` for options. The `mode` field gives you one of four reply shapes: `default`, `compact`, `firewall-check`, or `registry-firewall`. Set `notFoundAlerts` with `alerts: true` and `purlErrors: true` to ask for a record when a package is missing. Org calls can take one `labels` string.

You can pass a fixed `apiToken` or an `authProvider` to get a token for each call. The provider gives a token and a `basic` or `bearer` scheme. If you pass both, the client checks the fixed token and uses the provider for each call. If the provider fails, the call stops.

```typescript
const purlClient = new SocketPurlClient({
  authProvider: async () => ({
    token: await refreshApplicationToken(),
    authScheme: 'bearer',
  }),
})
```

### Patch client

Use `SocketPatchClient` to find patches by package, CVE, or GHSA. It can read patch data, ask for free package downloads, and get patch files and diffs. File calls give you bytes. Your app decides what to do with them.

### Malware client

`SocketPublicMalwareClient.checkPackages` keeps the order of the input list and keeps repeats. Check the result for each PURL. The states are `confirmed_malware`, `no_known_malware`, `unknown`, `unsupported`, and `error`. A package with `no_known_malware` can still pose risks. `candidateRevision` adds context to a call. Replies use `reuse: 'none'`.

This client rejects token options and URLs with login details. Check that the route is live before you use it. A disabled route gives a `404` failure result.

`loadFilter()` gets and saves the malware filter. It checks npm package versions. You can pass a name and version, an npm spec, or a PURL. Use `checkPackages` to check a `possible_match`.

```typescript
const malwareClient = new SocketPublicMalwareClient()
const filter = await malwareClient.loadFilter()
if (!filter.success) throw new Error(filter.error)

const purl = 'pkg:npm/example-package@1.0.0'
if (filter.data.checkPurl(purl) === 'possible_match') {
  const result = await malwareClient.checkPackages({ packages: [{ purl }] })
  if (result.success) console.log(result.data.results[0]?.status)
}
```

`SocketSdk.checkMalware` uses public package data. It gives one entry per input, even for repeats. Check `inputPurl` and `status` on each entry. The states are `complete`, `pending`, `not_found`, and `error`. An empty alert list only reflects done work when the status is `complete`.

## Auth and stopping a call

`SocketSdk` uses Basic auth by default. Set `authScheme: 'bearer'` for a Bearer token. If your custom `baseUrl` does not end in `/v0/`, set `apiV1BaseUrl` for v1 calls.

Use `signal` to stop calls and retry waits. Batch streams and scan polling can also take a signal for just that call. Once a stream gives you records from a reply, it cannot retry that reply.

## More org calls

These calls have SDK types and are outside the public OpenAPI specs.

- Use `startOrgFixComputation` to start work on a fix and `getOrgFixComputation` to check it.
- Use `uploadBlobs` and `createFullScanFromManifest` to start a scan with file hashes.
- Use `getOrgFullScanV1` to read a scan and `pollOrgFullScanV1` to wait for it. Read `data.status` to tell if a scan is `processing`, `complete`, or `failed`. A successful call can show a failed scan. A complete scan ends with a scores record. Read or close the record stream to free the connection.
- Use `downloadOrgPatchVerificationBundle` to get a gzip bundle when your token has access to verify patches.

These calls need org access and the right plan or grants. `getPatchPackages` and `streamPatchesFromScan` need org-wide access. Some patch file calls can use repo grants.
