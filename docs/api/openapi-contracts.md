# OpenAPI types

OpenAPI files describe what you can send to the API and what you can get back.

| API | Saved file        | Type import                        |
| --- | ----------------- | ---------------------------------- |
| v0  | `openapi.json`    | `@socketsecurity/sdk/types/api`    |
| v1  | `openapi-v1.json` | `@socketsecurity/sdk/types/api-v1` |

Use operation names for v0 and paths for v1.

```typescript
import type { paths } from '@socketsecurity/sdk/types/api-v1'
import type { OpReturnType } from '@socketsecurity/sdk/types/api-helpers'

type VersionHistory = OpReturnType<
  paths['/v1/orgs/{org_slug}/purl/versions/{purl}']['get']
>
```

`OpReturnType` lists the body types for success replies. A reply with no body adds `undefined`. `OpErrorType` lists the body types for `4xx` and `5xx` replies. The SDK still reads each reply based on its format, such as JSON, one JSON record per line, or bytes.

## Update the types

- Run `pnpm run generate-sdk` to get both specs and make new types.
- Add `--offline` to use the saved specs. Use `--v0-source PATH` or `--v1-source PATH` to read a local spec. Bundle any links to other spec files into the input first.
- Run `pnpm run check:api-contracts` to check the saved files without writing or using the network.
- Run `pnpm run build` and `pnpm run check:package-artifact` to pack the SDK and check its public imports and types.

The generator checks both inputs and makes all output before it writes files. It leaves local source paths out of the files. It keeps `retryable` optional on PURL errors, and keeps named metadata types on file upload bodies.

The [sync workflow](../../.github/workflows/chore-sync-openapi.yml) checks both specs. Its PR updates only the files on the shared contract list.
