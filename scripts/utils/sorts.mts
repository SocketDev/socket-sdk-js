/**
 * @file Deterministic string ordering for generated SDK docs.
 */
export function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
