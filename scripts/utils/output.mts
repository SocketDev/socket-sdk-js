/**
 * @file Console output for SDK build and validation scripts.
 */
export function createSectionHeader(
  name: string,
  options: { width?: number; borderChar?: string } = {},
): string {
  const border = (options.borderChar ?? '=').repeat(options.width ?? 56)
  return `${border}\n  ${name}\n${border}`
}
export function printHeader(name: string): void {
  console.log(createSectionHeader(name))
}
export function printFooter(): void {
  console.log('-'.repeat(56))
}
