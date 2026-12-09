# Contributing

Run these commands from the repository root.

```sh
pnpm install
pnpm run check --all
pnpm test
```

## Publish the SDK to npm

Use the **publish: npm** workflow on `main`. Both modes default to a dry run.

1. Choose `release-pr` to preview the version. Clear **dry-run** to open the preparation PR. Use **release-as** to choose a major, minor, or patch bump explicitly. Review and merge the PR.
2. Choose `publish` to build and verify the SDK tarball. Clear **dry-run** to stage the merged preparation with npm provenance.
3. Copy the stage ID from the workflow summary. Run `pnpm run approve:npm <stage-id>` and complete npm approval. The command starts the GitHub release workflow, which waits for that version and its provenance record to appear on npm before finalizing the release.

To explain a release in its PR title, keep the generated version prefix and append ` — <reason>`. For example, `chore(release): prepare v5.0.0 — require Node.js 24`.

Publishing builds the commit that introduced the prepared version, even if another change has since merged into `main`. Once the tarball passes verification, publishing reserves its immutable version tag. If staging fails after that point, recover the existing npm stage if one exists. Otherwise prepare the next version. The reserved tag stays in place.

If approval was interrupted after npm published the package, run the approval command again with the same stage ID to finish the GitHub release.

## Refresh the README coverage badge

Run `pnpm run cover`, then `pnpm run coverage:badge`. The badge shows the lowest whole percentage reached across lines, branches, functions, and statements.
