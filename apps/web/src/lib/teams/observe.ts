import { DATA_SOURCE_METHODS, type DataSource } from '@certinova/storage'

type Methods = Record<string, (...args: unknown[]) => Promise<unknown>>

/** The same source, telling `onError` about every failed call (and still failing it). */
export function observeErrors<T extends DataSource>(data: T, onError: (error: unknown) => void): T {
  const wrapped: Record<string, unknown> = { ...(data as object) }
  for (const [name, methods] of Object.entries(DATA_SOURCE_METHODS)) {
    const repository = data[name as keyof DataSource] as unknown as Methods
    const copy: Methods = {}
    for (const method of methods) {
      copy[method] = (...args) =>
        repository[method]!(...args).catch((error: unknown) => {
          onError(error)
          throw error
        })
    }
    wrapped[name] = Object.freeze(copy)
  }
  return Object.freeze(wrapped) as T
}
