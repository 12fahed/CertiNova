export const DATABASE_FILENAME = 'certinova.sqlite3'

export function databasePath(directory = '/'): string {
  return `${directory.replace(/\/+$/, '')}/${DATABASE_FILENAME}`
}
