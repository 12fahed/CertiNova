export function readRecordFragment(hash: string): string | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  return value.length > 0 ? value : null
}
