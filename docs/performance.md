# Performance

The web app is meant for batches of up to about 2,000 rows; the desktop app is for more. This page
records what `e2e/perf/rows-2000.perf.ts` measured on the web, what the desktop measurement
measured at 20,000 rows ([Desktop: 20,000 rows](#desktop-20000-rows)), and the budgets both
enforce.

## Web: 2,000 rows

### How it is measured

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

### Results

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

### Budgets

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

### Bottlenecks

No fix was needed for 2,000 rows. Worth knowing:

- Per-file PDFs repeat the template and fonts in each file: 19 KB per certificate here, 29 KB when
  verifiable (the QR code and the signed record). The in-memory fallback holds the whole ZIP until
  the download, so about 60 MB for 2,000 verifiable certificates; the app shows a notice above
  2,000 rows when the browser has no File System Access.
- Pausing lets the rows already handed to workers finish (up to about 160 here), so the counter
  moves a little after "Paused" shows.
- Heap and long-task numbers cover the main thread in Chromium only; worker memory is not measured.

## Desktop: 20,000 rows

### How it is measured

`apps/desktop/src/perf/` runs inside an optimised build of the desktop app (the Cargo feature
`smoke` lets `CERTINOVA_SMOKE_DIR` answer the folder and save dialogs; release builds never have
it), and `apps/desktop/scripts/perf.ts` starts the app on a fresh data folder and watches it from
outside. Through the app's own screens, as a person would use them:

1. Imports a CSV of 20,000 rows (name, course, email) into a project with the "Modern completion"
   starter design.
2. Scrolls the recipient grid from top to bottom one screen per frame, recording every frame.
3. On the Issue step, exports PDF files into a folder, PNG images (Screen size) into a folder, one
   ZIP of PDFs and one combined PDF (40 files of 500 pages, in a ZIP). Each run pauses at about a
   quarter, waits 1.5 s and resumes; paused time is not counted. The ZIPs are streamed to disk.
4. Starts another ZIP run and cancels it after 100 rows.
5. Kills the app and opens it again on the same data three times, to catch a launch that hangs
   after a killed one.

Memory is the resident memory (RSS) of the app process and of its WebKit processes, sampled every
half second. Frame times come from `requestAnimationFrame` on the page: WebKit has no long task
timing.

```bash
VITE_DESKTOP_PERF=true VITE_DIRECTORY_URL= pnpm desktop build --features smoke --no-bundle
pnpm --filter @certinova/desktop perf
```

Results go to `perf-results.json` in the run's folder. CI runs it on demand under Xvfb
(`.github/workflows/desktop-perf.yml`).

### Results

Machine: the laptop above (AMD Ryzen 5 7535HS, 6 cores, 12 threads, 12 GB RAM), Zorin OS 18.1,
WebKitGTK 2.52.6, Rust 1.101 release build. WebKit reports 8 cores to the page, so the pool runs
8 workers. Measured on 31 December 2026.

| Measure                                  | Desktop (Linux)                    |
| ---------------------------------------- | ---------------------------------- |
| Import 20,000 rows (file chosen → grid)  | 0.9 s                              |
| Grid: longest frame while scrolling      | 53 ms (95th percentile 20 ms)      |
| Grid: top to last row                    | 21.6 s (one screen per frame)      |
| 20,000 PDF files into a folder           | 3 min 14 s (9.7 ms each), 385 MB   |
| 20,000 PNG files into a folder           | 2 min 47 s (8.4 ms each), 441 MB   |
| One ZIP of 20,000 PDFs                   | 3 min 22 s (10.1 ms each), 388 MB  |
| One combined PDF (40 × 500 pages, a ZIP) | 19.7 s, 19 MB                      |
| Pause reacts (button → "Paused")         | 16–21 ms                           |
| Rows finished after pausing (in flight)  | 28–160                             |
| Cancel reacts (button → run gone)        | 76 ms                              |
| Longest frame while generating           | 143 ms (one frame per run at most) |
| Peak memory: app + WebKit processes      | 1.37 GB (app 232 MB, web 1.08 GB)  |
| Database after the run                   | 41 MB                              |
| Opening again after a killed launch      | 1.1 s, 3 of 3                      |

The page stays responsive while 8 workers draw: no more than one frame over 50 ms in any run, and
pause and cancel answer within a frame or two. Peak memory is about the same in every run (1.15 to
1.37 GB), so it does not grow with the batch: ZIPs and folders are written as the rows finish.
Most of it is WebKit's web process, which hosts the 8 render workers. No relaunch hung.

### Budgets

`scripts/perf.ts` fails above these. They leave room for CI runners, about three to four times
slower than the laptop.

| Measure                                     | Budget |
| ------------------------------------------- | ------ |
| Import 20,000 rows                          | 15 s   |
| Longest frame while scrolling               | 100 ms |
| 20,000 PDF files, or one ZIP of 20,000 PDFs | 15 min |
| 20,000 PNG files                            | 20 min |
| One combined PDF of 20,000 pages            | 5 min  |
| Pause and cancel react                      | 1 s    |
| Peak memory (app + WebKit)                  | 2.5 GB |
| Opening again after a killed launch         | 15 s   |

On a mid-range laptop, expect about 3 to 4 minutes for 20,000 PDFs or PNGs and under half a minute
for one combined PDF.

### Bottlenecks

No fix was needed for 20,000 rows. Worth knowing:

- Each issued batch keeps a row per certificate: about 7 MB of the database per 20,000-row batch
  (`batch_rows` and its indexes, 29 MB of the 41 MB after four batches).
- The ZIP of PDFs is 20 times the size of the combined PDF, as on the web: each file embeds the
  template and the font subsets again.
- Scrolling one screen per frame through 20,000 rows takes 21.6 s; a person dragging the scroll
  bar jumps instead.
