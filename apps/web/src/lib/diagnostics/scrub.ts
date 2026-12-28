/**
 * Removes what could identify someone from an error message before it goes in a diagnostic
 * report: emails, links and fragments, tokens, IDs, file paths, quoted text, names and long numbers.
 * It errs on the side of removing too much.
 */
const RULES: readonly (readonly [RegExp, string])[] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, '[url]'],
  [/[^\s@<>()[\]"'`,;:]+@[^\s@<>()[\]"'`,;:]+\.[^\s@<>()[\]"'`,;:]+/g, '[email]'],
  [/#[^\s"'<>]+/g, '[fragment]'],
  [/\beyJ[\w-]*\.[\w-]+(?:\.[\w-]+)?/g, '[token]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{12,}\b/gi, '[token]'],
  [/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{16,}\b/gi, '[token]'],
  [/\b[a-z]:\\[^\s"'<>]+/gi, '[path]'],
  [/(?:\/[\w.@~-]+){2,}\/?/g, '[path]'],
  [
    /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|«[^»\n]*»|(?<![\p{L}\p{N}])'[^'\n]*'(?![\p{L}\p{N}])/gu,
    '[text]',
  ],
  [/\b\p{Lu}[\p{Ll}'’-]+(?:[ \t]+\p{Lu}[\p{Ll}'’-]+)+/gu, '[name]'],
  [/\+?\d[\d ()-]{6,}\d/g, '[number]'],
]

const MAX_LENGTH = 300

export function scrubText(text: string): string {
  let out = text
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement)
  out = out.replace(/\s+/g, ' ').trim()
  return out.length > MAX_LENGTH ? `${out.slice(0, MAX_LENGTH - 1)}…` : out
}
