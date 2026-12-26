/** What element validators need to know about the rest of the design. */
export interface ParseContext {
  readonly fieldKeys: ReadonlySet<string>
  readonly elementIds: Set<string>
}
