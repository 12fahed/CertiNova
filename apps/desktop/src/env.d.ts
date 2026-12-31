interface ImportMetaEnv {
  /** `true` builds the smoke run into the app (src/smoke.ts). Never set for releases. */
  readonly VITE_DESKTOP_SMOKE?: string
  /** `true` builds the 20,000-row measurement into the app (src/perf/). Never set for releases. */
  readonly VITE_DESKTOP_PERF?: string
  /** Rows for the measurement; 20,000 when unset. */
  readonly VITE_DESKTOP_PERF_ROWS?: string
}
