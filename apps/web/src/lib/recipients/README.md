# Recipients (P5 logic)

Import, column matching, checks and photo matching for recipient lists. Pure TypeScript, no Vue,
safe to run in a worker. The UI and the storage wiring live elsewhere.

## Table model (`table.ts`)

- `Table = { columns: string[]; rows: string[][] }`. All values are strings, so leading zeros stay.
- `ImportResult = { table, meta }`. `ImportMeta` has `source` (storage's `RecipientSourceKind`),
  `fileName`, `encoding`, `delimiter`, `sheetName`, `url`, `hasHeader`, `headerLooksLikeData` and
  `warnings`.
- `buildTable(raw, { hasHeader })` trims cells, drops empty rows and unnamed empty columns, names
  blank headers "Column N" and repeats "Name (2)". It keeps 50,000 rows and 200 columns and adds
  a warning when it cuts.
- `toRecords(table)`, `manualTable(labels)`, `listSource(meta)` (for storage) and
  `warningMessage(warning)`.
- Failures throw `ImportError` with a `code` and a message for the user.

## Sources

| Module             | Entry point                                      | Notes                                                                        |
| ------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `csv.ts`           | `parseCsv(bytes, { hasHeader?, delimiter? })`    | 20 MB limit. Encoding from `encoding.ts`, delimiter from `delimiter.ts`.     |
| `xlsx.ts`          | `openWorkbook(bytes)` → `{ sheets, read(name) }` | Rejects `.xls`. The reader can be injected.                                  |
| `paste.ts`         | `parsePaste(text, { hasHeader? })`               | Tab-separated text, or one name per line into a "Name" column.               |
| `google-sheets.ts` | `fetchGoogleSheet(link, { fetch?, signal? })`    | Public sheets only. `parseSheetsUrl`, `csvUrls` and `sheetUrl` are exported. |

- **Encoding:** a BOM decides (UTF-8, UTF-16 LE or BE). Then UTF-16 without a BOM (zero-byte
  pattern), then strict UTF-8, then Windows-1252 with an `encoding-guessed` warning.
- **Delimiter:** comma, semicolon, tab and pipe are each scored on the first 50 records with a
  quote-aware counter. The winner splits most records into the same number of fields (at least
  two). More fields breaks a tie, then that order.
- **Header:** the first row is the header unless every cell looks like data (a number, date,
  email or person's name with no header word) and matches the kind of the column below.
  `hasHeader: true | false | 'auto'` lets the UI override, and `meta.headerLooksLikeData` tells
  it when to offer the toggle.
- **XLSX cells:** a date shows in its cell's format (`dd/mm/yyyy`, `d mmmm yyyy`, …). The
  locale short date (built-in format 14) and unknown formats use ISO `yyyy-mm-dd`. Numbers are
  rounded to 15 significant digits with no exponent. `00000`, `0.00`, `#,##0` and `%` formats
  apply. Booleans are `TRUE`/`FALSE`. A formula gives its cached value.
- **Google Sheets:** the `export?format=csv` endpoint first. If it fails at the network level
  (CORS), it tries `gviz/tq?tqx=out:csv`. A published link uses `/d/e/<id>/pub?output=csv`.
  401/403, an HTML page or a redirect to `accounts.google.com` throws `sheets-not-public`. So do
  network failures on every endpoint. Requests send no cookies or referrer.

## Matching (`match.ts`)

- `suggestFieldMap(columns, fields)` returns `{ map, confidence }`. `map` is column → field key
  or `null`, and confidence is `exact`, `likely` or `none`.
  - Exact: the key, label or a synonym after `normalizeLabel`. A synonym is a name synonym for
    the name field (English and Hindi), or a `SYNONYM_GROUPS` entry when the design has a field
    from that group.
  - Likely: every word of a candidate is in the header, weighted so "Course Name" means course.
    A typo within edit-distance similarity of 0.75 also counts.
  - Each field gets one column, assigned greedily and deterministically.
- `applyFieldMap(record, map, fields)` gives `RowValues`. Unmapped fields are left out.
- `storedFieldMapper(map)` and `suggestingFieldMapper()` implement the P4 `FieldMapper`.

## Checks (`checks.ts`)

- `requirements(design | designs)` returns `{ required, nameField, photoFields }`. Fields count
  when they appear in visible text, plain QR runs or photo elements. The name field always
  counts. `requiredFields(...)` returns the keys only.
- `checkRows(records, map, required, { nameField, photoFields, hasPhoto })` returns
  `{ problems, summary }`.
  - An empty required value is `missing` and blocks issuing.
  - A photo value with no match is `missing-photo` and blocks issuing.
  - A repeat of an earlier row is `duplicate` and only warns. Rows repeat when their normalised
    name (NFC, case-folded, spaces collapsed) and every other mapped field match. It points to
    the first row.
  - The summary has counts per field, `unmapped` required fields and `canIssue`.
- `summaryNotices`, `problemText` and `problemRows` give the UI its text and filters. Rows count
  from 1 in text.

## Photos

- `photo-files.ts` reads images from a ZIP (`readPhotoZip`) or a picked folder
  (`readPhotoFolder`).
  - It skips folders, `__MACOSX`, hidden files, `Thumbs.db` and `desktop.ini`.
  - It sniffs bytes for PNG, JPEG or WebP.
  - Limits: 15 MB per file (skipped), 500 MB in total and 20,000 entries (both throw).
  - ZIP sizes are checked from the directory before unpacking, and fflate never writes past the
    declared size.
- `photos.ts`: `preparePhotos(files, { codec?, maxSide = 1600, quality = 0.9 })` decodes each
  photo. WebP becomes PNG. A photo longer than 1600 px is scaled down in its own format. The
  codec can be injected (`browserPhotoCodec` by default). `photoInput(photo)` gives storage's
  `RecipientPhotoInput`.
- `photo-match.ts`: `createPhotoIndex(photos)` and `matchPhotos(values, photos)`. A value matches
  on the storage key (`photoFileKey`), then on the name without extension. The report lists
  matched rows, rows without a photo, unused files and ambiguous names.

## Large lists (`row-count.ts`)

`rowCountNotice(count, 'web' | 'desktop')` warns above 2,000 rows on the web only.
