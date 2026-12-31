# Performance: 2,000 rows on the web

The web app is meant for batches of up to about 2,000 rows; the desktop app is for more. This page
records what `e2e/perf/rows-2000.perf.ts` measured and the budgets it enforces.

## How it is measured

The spec runs against production builds with the real CSP (the same setup as the
[end-to-end tests](../e2e/README.md)):

1. Imports a CSV of 2,000 rows (name, course, email) into a project with the "Modern completion"
   starter design (Letter landscape, PDF template, three bundled fonts).
2. Scrolls the recipient grid from top to bottom one screen per frame, recording the longest frame.
3. On the Issue step, generates a ZIP of PDFs, then one combined PDF (four files of 500 pages, in a
   ZIP). Each run pauses at about a quarter, waits 1.5 s and resumes. Long tasks on the main thread
   (`PerformanceObserver`, Chromium only) and the main thread's JS heap
   (`performance.memory`, Chromium only) are sampled during the run. Worker memory is not included.
4. Starts another ZIP run and cancels it after 100 rows.
5. Signs in, sets up device signing and issues 2,000 verifiable certificates (ZIP of PDFs, the image
   on the verify page off).

Downloads use the in-memory fallback (no File System Access save dialog in headless browsers), the
path Firefox and Safari users take. Time spent paused is not counted.

```bash
pnpm db:start
pnpm e2e:perf                              # Chromium
E2E_PERF_BROWSER=firefox pnpm e2e:perf     # Firefox
```

Results are written to `e2e/.cache/perf/<browser>.json`. CI runs the spec nightly and on demand
(`.github/workflows/e2e-perf.yml`) and keeps the JSON as an artifact.

## Results

Machine: laptop with an AMD Ryzen 5 7535HS (6 cores, 12 threads), 12 GB RAM, Linux, on mains
power; headless Chromium 1260 and Firefox 1589 from Playwright 1.66.1. Measured on 28 December 2026.

| Measure                                 | Chromium                      | Firefox               |
| --------------------------------------- | ----------------------------- | --------------------- |
| Import 2,000 rows (file chosen → grid)  | 0.4 s                         | 0.7 s                 |
| Grid: longest frame while scrolling     | 33 ms                         | 17 ms                 |
| Grid: top to last row                   | 1.9 s                         | 1.8 s                 |
| ZIP of 2,000 PDFs                       | 17.8 s (8.9 ms each)          | 26.6 s (13.3 ms each) |
| ZIP size                                | 38.6 MB                       | 38.6 MB               |
| One combined PDF (4 × 500 pages)        | 2.2 s                         | 2.7 s                 |
| Combined size                           | 1.9 MB                        | 1.9 MB                |
| 2,000 verifiable certificates (ZIP)     | 21.2 s (10.6 ms each)         | 31.1 s (15.5 ms each) |
| Verifiable ZIP size                     | 58.2 MB                       | 58.2 MB               |
| Pause reacts (button → "Paused")        | 61–121 ms                     | 95–129 ms             |
| Rows finished after pausing (in flight) | 28–100                        | 16–160                |
| Cancel reacts (button → run gone)       | 172 ms                        | 183 ms                |
| Main-thread long tasks while generating | 0                             | not measurable        |
| Peak main-thread JS heap                | 40 MB plain, 68 MB verifiable | not measurable        |

The drawing runs in a worker pool, so the main thread stays free: no long task over 50 ms was
recorded during any run, and the page answers pause and cancel within a few frames. A ZIP of PDFs
is about 20 times larger than the combined PDF because each file embeds the template and the font
subsets again; the combined PDF shares them.

## Budgets

The spec fails above these. They leave room for CI runners, which are about three to four times
slower than the laptop above.

| Measure                         | Budget  |
| ------------------------------- | ------- |
| Import 2,000 rows               | 3 s     |
| Longest frame while scrolling   | 100 ms  |
| ZIP of 2,000 PDFs               | 2 min   |
| One combined PDF of 2,000 pages | 1 min   |
| 2,000 verifiable certificates   | 2.5 min |
| Pause and cancel react          | 1 s     |

On a mid-range laptop, expect up to about a minute for 2,000 PDFs and a few seconds for one
combined PDF.

## Bottlenecks

No fix was needed for 2,000 rows. Worth knowing:

- Per-file PDFs repeat the template and fonts in each file: 19 KB per certificate here, 29 KB when
  verifiable (the QR code and the signed record). The in-memory fallback holds the whole ZIP until
  the download, so about 60 MB for 2,000 verifiable certificates; the app shows a notice above
  2,000 rows when the browser has no File System Access.
- Pausing lets the rows already handed to workers finish (up to about 160 here), so the counter
  moves a little after "Paused" shows.
- Heap and long-task numbers cover the main thread in Chromium only; worker memory is not measured.
