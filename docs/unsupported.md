# Older API calls

The SDK leaves out some old API calls. Use a newer SDK method below. For an old GET path, use [`getApi`](./concepts.md#escape-hatches). For POST or PUT, use `sendApi`. Send a DELETE call with your own HTTP client.

| Old API call              | Path                                       | Use this SDK method                              |
| ------------------------- | ------------------------------------------ | ------------------------------------------------ |
| `createReport`            | `PUT /report/upload`                       | `createFullScan`                                 |
| `getReport`               | `GET /report/view/{id}`                    | `getFullScan`                                    |
| `getReportList`           | `GET /report/list`                         | `listFullScans`                                  |
| `deleteReport`            | `DELETE /report/delete/{id}`               | `deleteFullScan`                                 |
| `getReportSupportedFiles` | `GET /report/supported`                    | `getSupportedFiles`                              |
| `GetOrgDiffScan`          | `GET /orgs/{org_slug}/full-scans/diff`     | `createOrgDiffScanFromIds` and `getDiffScanById` |
| `GetOrgFullScanDiffGfm`   | `GET /orgs/{org_slug}/full-scans/diff/gfm` | `getDiffScanGfm`                                 |
| `saturateLicensePolicy`   | `POST /saturate-license-policy`            | `updateOrgLicensePolicy` and `viewLicensePolicy` |
| `getRepoList`             | `GET /repo/list`                           | `listRepositories`                               |

The SDK still offers `getScoreByNpmPackage` and `getIssuesByNpmPackage` for old code. For new code, use `batchPackageFetch` for package data or `batchOrgPackageFetch` for org rules.
