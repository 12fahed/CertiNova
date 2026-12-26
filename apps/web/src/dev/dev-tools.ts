import type { DataSource, RecipientList, RecipientValues } from '@certinova/storage'

/** Development-only helpers on `window.__certinovaDev`, for manual and browser tests. */
export interface DevTools {
  /**
   * Adds a recipient list to a project, as P5's import will. `rows` are objects by column, or
   * arrays in column order.
   */
  seedRecipients(
    projectId: string,
    name: string,
    columns: string[],
    rows: (RecipientValues | string[])[],
  ): Promise<RecipientList>
}

declare global {
  interface Window {
    __certinovaDev?: DevTools
  }
}

export function createDevTools(data: () => DataSource): DevTools {
  return {
    seedRecipients(projectId, name, columns, rows) {
      const values = rows.map((row) =>
        Array.isArray(row)
          ? Object.fromEntries(columns.map((column, i) => [column, row[i] ?? '']))
          : row,
      )
      return data().recipients.createList({ projectId, name, columns, rows: values })
    },
  }
}
