# Contributing

Run these commands from the repository root.

```sh
pnpm install
pnpm run check --all
pnpm test
```

## Publish the SDK to npm

1. Run `pnpm run publish:npm` with an authenticated GitHub CLI to check the tarball on `main`. The default run builds and tests the package with read-only permissions.
2. Run `pnpm run publish:npm --publish` to open a release preparation PR. Review and merge it, then repeat the command to stage the verified tarball with npm provenance. In the **publish: npm** Actions workflow, clearing **dry-run** selects the same release path.
3. Copy the stage ID from the workflow summary. Run `pnpm run approve:npm <stage-id>` and complete npm approval. The command starts the GitHub release workflow, which waits for that version and its provenance record to appear on npm before finalizing the release.

If approval was interrupted after npm published the package, run the approval command again with the same stage ID to finish the GitHub release.

## Refresh the README coverage badge

Run `pnpm run cover`, then `pnpm run coverage:badge`. The badge shows the lowest whole percentage reached across lines, branches, functions, and statements.
