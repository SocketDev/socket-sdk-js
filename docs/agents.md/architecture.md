# SDK layout

- `src/index.mts` lists the main exports.
- `src/socket-sdk-class.mts` holds the `SocketSdk` class.
- `src/api-client.mts` and `src/http-client.mts` build and send requests.
- `src/types/` holds SDK types. `types/` holds the public API types.
- `test/` holds tests. `test/utils/` holds test helpers.

## Build and test

Run these at the repo root.

| Command                  | What it does                                         |
| ------------------------ | ---------------------------------------------------- |
| `pnpm run build`         | Builds the bundles and types.                        |
| `pnpm run build --watch` | Rebuilds the main source bundle when a file changes. |
| `pnpm test`              | Runs tests. Pass a path to run just that file.       |
| `pnpm run type`          | Checks types.                                        |
| `pnpm run lint`          | Checks code style and rules.                         |
| `pnpm run cover`         | Runs tests with coverage.                            |

Rolldown build files and the Vitest test file live in `.config/`. Type checks use `tsconfig.json`. Type output uses `tsconfig.dts.json`.

GitHub runs checks on Linux and tests on Linux, macOS, and Windows. It also checks the built SDK on Node.js 18.20.8. See [the CI workflow](../../.github/workflows/ci-gates.yml).

## Make changes

- Use `.mts` for TypeScript modules and add an `@file` line.
- Use a type or `unknown` for data you must check.
- Use the SDK HTTP helpers so requests keep their retry rules and hooks.
- Test both good and bad replies. For request tests, use the helpers in [`test/utils/environment.mts`](../../test/utils/environment.mts).
- Test paths on Windows when you change file handling.

See [the stream queue](./batch-generator-pool.md) for how batch streams share work.
