// Structured logs without personal data: no IPs, tokens, user IDs, emails or report text.
export interface LogFields {
  readonly [key: string]: string | number | boolean | null | undefined
}

export interface Logger {
  info(event: string, fields?: LogFields): void
  warn(event: string, fields?: LogFields): void
  error(event: string, fields?: LogFields): void
}

export const consoleLogger: Logger = {
  info: (event, fields) => console.log(JSON.stringify({ level: 'info', event, ...fields })),
  warn: (event, fields) => console.warn(JSON.stringify({ level: 'warn', event, ...fields })),
  error: (event, fields) => console.error(JSON.stringify({ level: 'error', event, ...fields })),
}

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} }
