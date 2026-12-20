# Contributing

Use the Node version in [`.node-version`](./.node-version). Run these at the repo root.

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm test
```

Run `pnpm run docs:api` after you change public methods, types, or their docs.

## Publish to npm

Run **publish: npm** on `main`. It starts in dry-run mode.

1. Pick `release-pr` to see the new version. Set `release-as` to pick a bump if needed. Clear **dry-run** to open the release PR. Review and merge it.
2. Pick `publish` and clear **dry-run** to build, check, and stage the package.
3. Copy the stage ID from the run summary. Run `pnpm run approve:npm <stage-id>` and approve the stage on npm. The GitHub release waits for the npm version and its provenance record.

To add a reason to the release PR title, keep its prefix. For example, `chore(release): prepare v5.0.0 — require Node.js 24`.

The workflow builds the commit that added the prepared version. It sets the version tag after it checks the tarball. If staging fails after that, use the same npm stage if you have one. If there is no stage to resume, prepare a new version. The old tag stays in place.

If npm has the package but the GitHub release stopped, run the approval command again with the same stage ID.

## Update the coverage badge

Run `pnpm run cover`, then `pnpm run coverage:badge`. The badge shows the lowest whole percent across lines, branches, functions, and statements.
