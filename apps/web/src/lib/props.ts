/** Optional props as Vue sees them (`T | undefined`) narrowed for `exactOptionalPropertyTypes`. */
export type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> }

/** Drops `undefined` entries so wrapped Reka UI components keep their own defaults. */
export function defined<T extends object>(value: T): Defined<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Defined<T>
}

/** Props without `class`, which the wrapper merges itself. */
export function withoutClass<T extends { class?: unknown }>(props: T): Defined<Omit<T, 'class'>> {
  const { class: _, ...rest } = props
  return defined(rest)
}
