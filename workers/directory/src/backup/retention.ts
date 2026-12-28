export const RETENTION = {
  /** The newest daily backups to keep. */
  daily: 30,
  /** Months whose first backup is kept, newest first. */
  monthly: 12,
} as const

export const BACKUP_EXTENSION = '.cnbak'

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

/** `d1/<database>/<yyyy>/<mm>/<dd>.cnbak`, in UTC. */
export function backupKey(database: string, time: number): string {
  const date = new Date(time)
  return `${backupPrefix(database)}${pad(date.getUTCFullYear(), 4)}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}${BACKUP_EXTENSION}`
}

export const backupPrefix = (database: string): string => `d1/${database}/`

const KEY_DATE = /^(\d{4})\/(\d{2})\/(\d{2})\.cnbak$/

/**
 * The backups to delete under one database's prefix: all but the newest `daily` ones and the
 * first backup of each of the newest `monthly` months. Counting backups, not days, means a
 * stopped cron never deletes the last good copies. Keys in another shape are never touched.
 */
export function expiredBackups(
  keys: readonly string[],
  prefix: string,
  retention: { daily: number; monthly: number } = RETENTION,
): string[] {
  const dated = keys
    .filter((key) => key.startsWith(prefix))
    .map((key) => ({ key, match: KEY_DATE.exec(key.slice(prefix.length)) }))
    .filter((entry): entry is { key: string; match: RegExpExecArray } => entry.match !== null)
    .map(({ key, match }) => ({ key, date: `${match[1]}-${match[2]}-${match[3]}` }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

  const keep = new Set(dated.slice(0, retention.daily).map((entry) => entry.key))
  const firstOfMonth = new Map<string, string>()
  // Newest first, so the last write for a month is its earliest backup.
  for (const entry of dated) firstOfMonth.set(entry.date.slice(0, 7), entry.key)
  ;[...firstOfMonth.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, retention.monthly)
    .forEach(([, key]) => keep.add(key))
  return dated.filter((entry) => !keep.has(entry.key)).map((entry) => entry.key)
}
