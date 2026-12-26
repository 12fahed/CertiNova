declare module 'vitest' {
  export interface ProvidedContext {
    /** Rewrite golden baselines instead of comparing (`pnpm test:golden:update`). */
    updateGolden: boolean
  }
}

export {}
