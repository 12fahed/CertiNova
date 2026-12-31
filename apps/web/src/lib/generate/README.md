# Generate

Draws a batch of certificates on this device and writes one output file: a ZIP of PDFs, a combined
PDF (split every 500 pages), or a ZIP of PNGs. The desktop app can write the PDFs or PNGs as files
in a folder instead. No UI here: the Issue screen drives it.

```ts
import {
  chooseOutputSink,
  createAppAssetSource,
  outputTarget,
  startGenerate,
  validateJob,
  webPool,
} from '@/lib/generate/index.ts'

const problem = validateJob(job, { keys }) // GenerateError | null, before anything runs
// In the click handler: the save dialog opens only during a user gesture.
const sink = await chooseOutputSink(outputTarget(job.format, job.projectTitle, rowCount))
if (!sink) return // the person closed the dialog

const run = startGenerate(job, {
  assets: createAppAssetSource({ store, imageSize, photos }),
  sink,
  pool: webPool,
  keys, // verifiable only: a KeyProvider (P7/P8)
  usage, // UsageReporter, P10
  verifyOrigin, // setting, default https://certinova.pages.dev
  onProgress: (p) => show(p), // done, failed, total, ratePerSecond, secondsLeft, threads, state
  onRows: (rows) => store(rows), // in row order, as they reach the output
})
run.pause()
run.resume()
run.cancel()
const result = await run.result // never rejects
if (result.output?.kind === 'memory') downloadBlob(result.output.blob, result.output.name)
```

## Job

| Field                       | Meaning                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `kind`                      | `plain` (no record), `sample` (test export), `verifiable` (signed records).                                           |
| `design`                    | The design version snapshot the batch issues.                                                                         |
| `rows`                      | `GenerateRow[]` or a `GenerateRowSource` (`count`, `read(offset, limit)`), read chunk by chunk.                       |
| `GenerateRow`               | `number` (shown to people), `values` (mapped field values), `email?`, `stored?` (record + signature, download again). |
| `format`                    | `{ type: 'pdf-zip' }`, `{ type: 'pdf-combined' }`, `{ type: 'png-zip', scale?: 1 \| 2 \| 'print' }`.                  |
| `format.folder`             | `true` on the ZIP types: one file per row, into a `FolderSink` (desktop).                                             |
| `fileNamePattern`           | Default `{name} - {project}`. See [File names](#file-names).                                                          |
| `projectTitle`, `issueDate` | Record `p` and `t`; also the PDF title and ZIP entry dates.                                                           |
| `expiryDate?`               | Record `x` ("Ends on a date"). Null or absent: no end date.                                                           |
| `designHash?`               | `computeDesignHash(snapshot bytes)`, when "Show the certificate image on the verify page" is on.                      |
| `privacyMode?`              | Record `h` + `s` instead of `n`. Off by default.                                                                      |

`validateJob` refuses: no rows, an empty project title, a sample or verifiable job on a design
without a name field, verifiable without `keys`, a verify origin that is not a bare origin, an end
date before the issue date, a design hash that is not 16 bytes.

## Records

| Kind         | Record                                                                                        | Verify QR              | Embedded in the file |
| ------------ | --------------------------------------------------------------------------------------------- | ---------------------- | -------------------- |
| `plain`      | None. `{short-id}` prints nothing.                                                            | Left out of the design | Nothing              |
| `sample`     | `z: 1`, signed with a throwaway key made for the job (`crypto.getRandomValues`), never stored | The signed sample URL  | The sample URL       |
| `verifiable` | Signed with the `KeyProvider`'s `Signer`                                                      | The verify URL         | The verify URL       |

- Fields come from `recordInputs(design, values)` (`@certinova/render/layout`), the same function
  the layout report uses: the name field's raw value, every other non-empty field except photo
  fields. Each row gets a new random 16-byte ID.
- The record is signed on the page (a non-extractable key can stay there), just before its chunk
  goes to a thread. The URL size is known before signing (the signature has a fixed length): over
  700 bytes the row is drawn with `urlSize: 'warn'`; over 1200 bytes it fails with
  `url_too_long`. `checkVerifyUrlSizes(job, origin)` lists those rows before a run.
- **Download again.** A row with `stored` reuses its record and signature byte for byte: the same
  verify URL, QR code and embedded record. Short ID and printed dates come from the record. With
  the same design, values, origin and photos the files are identical (PDF: no dates or IDs
  written; ZIP: entry dates are the issue date). Draw with the batch's own photos
  (`loadBatchPhotos(data.batches, batchId)`), so deleted or replaced list photos do not matter.
- PDFs store the URL in XMP and the Info dictionary, PNGs in an iTXt chunk (`@certinova/record`).
  A combined PDF holds many records and the extractor accepts one per file, so it embeds none; each
  page's QR code carries its record.
- `RowOutcome.record` holds `cbor`, `signature`, `url`, `shortId`: store them with the batch row
  (`onRows`). `listPhotoIds(rows)` gives the list photos to pass as `photoIds` to
  `batches.create`/`addRows`, so the batch keeps them.

## Threads

```
page                                     drawing threads (module workers)
────                                     ────────────────────────────────
rows ─► record, sign, file name,
        photos (bytes read here) ─chunk─► layout (HarfBuzz) ─► paint PDF/PNG ─► bytes (transferred)
◄──────────── in row order ◄────────────┘
ZIP stream ─► sink
```

- `threadCount()` = clamp(`navigator.hardwareConcurrency` − 1, 1, 4) module workers
  (`generate.worker.ts`). Each loads HarfBuzz and its own layout engine once; bundled fonts load
  by URL; uploaded fonts, images and the PDF template are sent once with `init`; photos travel
  with the chunk that uses them. The painters are imported on first use, so a PNG job never loads
  pdf-lib and a PDF job never loads the canvas painter. The worker imports
  `@certinova/render/layout` (no painters): 45 KB, against 478 KB for the scan worker that
  imports the main entry.
- Rows go out in chunks (4 for PDF files, 2 for PNG 2×, 1 for 300 dpi, 20 for a combined PDF), at
  most 2 chunks per thread in flight, so memory stays bounded whatever the batch size. Results are
  committed and reported in row order.
- A worker that fails to start is dropped; if none starts, the page draws instead (one console
  warning, `result.fellBack`). A thread that breaks mid-run has its stateless chunks drawn again
  elsewhere; a combined PDF part it held cannot be recovered, so the run fails (`thread_failed`).
- Every command runs through `createThreadHandler(createThreadRenderer(...))`, in workers and on
  the page alike. Tests use the same code in-process with Node fonts.

### Combined PDF

Threads lay out pages in parallel and return scenes; each part of up to 500 pages is assembled by
one thread, pinned when the part starts, so fonts, images and the template are embedded once per
part. Parts can be assembled on different threads at the same time. One part is written as the
PDF itself; more parts become a ZIP of `<project> - part 1 of 3.pdf` and so on. Parts are cut by
row position, so failed rows make a part shorter.

Why: in Node, layout takes 3.4 ms a row and adding a page to a combined PDF 2.7 ms (+0.24 ms to
save). Building a whole part in one thread costs both; splitting layout from assembly lets the
assembling thread take only the 2.7 ms while others lay out. Measured in Chromium (500 rows,
classic starter): 1 thread 181 rows/s, 2 threads 274/s, 4 threads 267/s (one assembler is the
limit); 1500 rows (3 parts): 1 thread 197/s, 4 threads 337/s, because parts overlap.

## Output

| Format                | Output                                                                              |
| --------------------- | ----------------------------------------------------------------------------------- |
| `pdf-zip`             | ZIP of one PDF per row, with its record.                                            |
| `pdf-combined`        | One PDF up to 500 rows, else a ZIP of 500-page parts. No embedded record.           |
| `png-zip`, `scale: 1` | 1 px per pt (72 dpi): A4 is 842 × 596 px.                                           |
| `png-zip`, `scale: 2` | 2 px per pt (144 dpi): A4 is 1684 × 1191 px.                                        |
| `png-zip`, `'print'`  | 300 dpi (300/72 px per pt): A4 is 3508 × 2481 px. About 35 MB of canvas per thread. |

ZIPs are streamed with fflate, entries stored (PDFs and PNGs are compressed already), UTF-8
names, ZIP64 when needed. `outputTarget(format, title, rows)` gives the name and type.

**Sinks** (`OutputSink`: `write`, `close`, `abort`):

- `openFileSink`: `showSaveFilePicker` and a writable stream, so the file goes to disk as it is
  made (Chromium browsers). `abort` discards the stream and deletes the file where the browser
  can (`FileSystemHandle.remove`, Chromium).
- `createMemorySink`: Blob parts, folded into a Blob every 16 MB so the browser can keep them off
  the JS heap. Firefox and Safari use this. `inMemoryExportNotice(rows, sink.kind)` is true above
  `IN_MEMORY_NOTICE_ROWS` (2000) rows, for a notice.
- `chooseOutputSink` picks one; call it in the click handler.

**Folder sinks** (`FolderSink`: `add(name, bytes)`, `close`, `abort`), for `folder: true`:
`createFolderSink(files)` over a `FolderFiles` (the desktop app passes its Rust commands). Each
certificate becomes one file. A name that is already in the folder is never replaced: the file gets
` (2)`, ` (3)` … (`numberedName`, still at most 150 bytes), and the result counts these as
`renamed`. `abort` deletes only the files this export wrote. The combined PDF has no folder form.

## File names

Tokens: `{name}` (the name field), `{row}`, `{short-id}`, `{project}`, `{date}` (issue date,
`yyyy-mm-dd`) and `{<field key>}`. Unknown tokens stay as typed (`unknownTokens` lists them).
Names are NFC, with `<>:"/\|?*` and control characters replaced by `_`, whitespace runs collapsed,
no leading dots or trailing dots and spaces, Windows device names (`CON`, `COM1` …) prefixed with
`_`, and at most 150 UTF-8 bytes with the extension (cut at a grapheme). Repeats, ignoring case,
get ` (2)`, ` (3)` …; an empty name becomes `Certificate <row>.pdf`.

## Control and results

`pause()` stops handing out rows; chunks on a thread finish. `cancel()` stops the threads, aborts
the sink and resolves the result as `cancelled`. Progress has the rate over the last 5 s and the
time left at that rate (null while paused). A row that cannot be drawn (no name, a photo missing,
a link too long, a painter error) is reported in `result.failures` with a code; the batch goes on.
`UsageReporter.generate({ kind, count, format })` is called once when a plain or verifiable run
finishes (not for test exports); `noUsageReporter` until P10.

`buildRecipientsCsv(csvRowsFrom(result.rows))`: names, emails (`GenerateRow.email`; find the
column with `findEmailColumn`), file names, verify links (verifiable) and short IDs, as UTF-8 with
a BOM and CRLF. Cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'`.

## Speed and memory

Chromium 12-core laptop, 4 workers, classic starter (PDF template, Latin and Devanagari name),
verifiable, production build:

| Format             | Rows | Rows/s  | Output  | Page heap peak |
| ------------------ | ---- | ------- | ------- | -------------- |
| `pdf-zip`          | 500  | 80–91   | 16.5 MB | 32 MB          |
| `pdf-zip`          | 3000 | 88      | 100 MB  | 67 MB          |
| `pdf-combined`     | 500  | 255–284 | 3.1 MB  | 22 MB          |
| `pdf-combined`     | 3000 | 343     | 19 MB   | 78 MB          |
| `png-zip` 2×       | 500  | 140–154 | 88 MB   | 63 MB          |
| `png-zip` 2×       | 2000 | 151     | 356 MB  | 98 MB          |
| `png-zip` 1×       | 500  | 299     | 35 MB   |                |
| `png-zip` 300 dpi  | 100  | 22      | 47 MB   |                |
| page fallback, PDF | 50   | 32      |         |                |

One PDF per row costs about 30 ms of thread time (fonts subset and the template embedded in every
file); a combined page about 6 ms. The page heap (main thread only, `performance.memory`) grows
far slower than the output, which lives in Blobs or on disk.

## Tests

`pnpm test` (Node): records (plain, sample, verifiable, privacy, stored reuse, URL sizes), file
names, CSV, ZIP streaming, sinks, end-to-end runs with in-process threads (records in PDFs and
PNGs, download-again byte identity, failures, combined split at 500, batch photos after the list
photo is deleted), and pause, resume, cancel and pool fallback with a fake pool. Node has no
OffscreenCanvas, so PNG runs there use a fake painter.
