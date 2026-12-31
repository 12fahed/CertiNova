// Cloudflare Pages `_headers`: rules of a path pattern and indented `Name: value` lines. A
// request gets the headers of every matching rule in order; a repeated header is joined with a
// comma, and `! Name` drops what earlier rules set.

export interface HeaderRule {
  readonly path: string
  /** Header names to drop from earlier rules before this rule's own are added. */
  readonly detach?: readonly string[]
  readonly headers: Readonly<Record<string, string>>
}

/** Pages limits: 100 rules, 2,000 characters a line. */
export const MAX_RULES = 100
export const MAX_LINE = 2000

export function renderHeadersFile(rules: readonly HeaderRule[], comment?: string): string {
  if (rules.length > MAX_RULES) throw new Error(`_headers has more than ${MAX_RULES} rules`)
  const lines: string[] = comment ? comment.split('\n').map((line) => `# ${line}`) : []
  for (const rule of rules) {
    lines.push(rule.path)
    for (const name of rule.detach ?? []) lines.push(`  ! ${name}`)
    for (const [name, value] of Object.entries(rule.headers)) lines.push(`  ${name}: ${value}`)
  }
  const long = lines.find((line) => line.length > MAX_LINE)
  if (long) throw new Error(`_headers line is longer than ${MAX_LINE}: ${long.slice(0, 60)}…`)
  return `${lines.join('\n')}\n`
}

export function parseHeadersFile(text: string): HeaderRule[] {
  const rules: { path: string; detach: string[]; headers: Record<string, string> }[] = []
  for (const raw of text.split('\n')) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    if (!/^\s/.test(raw)) {
      rules.push({ path: raw.trim(), detach: [], headers: {} })
      continue
    }
    const rule = rules[rules.length - 1]
    if (!rule) throw new Error(`header line before any path: ${raw}`)
    const line = raw.trim()
    if (line.startsWith('! ')) {
      rule.detach.push(line.slice(2).trim())
      continue
    }
    const colon = line.indexOf(':')
    if (colon < 1) throw new Error(`not a header line: ${raw}`)
    rule.headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim()
  }
  return rules
}

function patternMatches(pattern: string, pathname: string): boolean {
  const escaped = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z]\w*/g, '[^/]+'))
    .join('.*')
  return new RegExp(`^${escaped}$`).test(pathname)
}

/** The headers Pages would send for a path (lower-case names), after the rules in order. */
export function headersFor(rules: readonly HeaderRule[], pathname: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const rule of rules) {
    if (!patternMatches(rule.path, pathname)) continue
    for (const name of rule.detach ?? []) out.delete(name.toLowerCase())
    for (const [name, value] of Object.entries(rule.headers)) {
      const key = name.toLowerCase()
      const previous = out.get(key)
      out.set(key, previous === undefined ? value : `${previous}, ${value}`)
    }
  }
  return out
}
