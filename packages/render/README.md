# @certinova/render

The layout engine (ADR [004](../../docs/adr/004-one-layout-engine-two-painters.md)). It reads a
design ([FORMAT.md](FORMAT.md)) and one row of values, and returns a **scene**: a display list that
the canvas painter and the PDF painter both draw without running layout again.

HarfBuzz (harfbuzzjs) shapes all text. Fonts come from [`@certinova/fonts`](../fonts/README.md) or
from uploaded font assets.

## API

```ts
import { createWebFontSource } from '@certinova/fonts'
import { createLayoutEngine, loadHarfBuzzShaper, parseDesign, sampleRow } from '@certinova/render'

const parsed = parseDesign(json) // Result<DesignDocument>
if (!parsed.ok) throw new Error(`${parsed.code} at ${parsed.path}: ${parsed.message}`)

const engine = createLayoutEngine({
  shaper: await loadHarfBuzzShaper(),
  fonts: { bundled: createWebFontSource(), assets: (sha256) => loadAssetBytes(sha256) },
  assets: {
    imageSize: (sha256) => readImageSize(sha256), // { width, height } in pixels, or undefined
    photo: (fileName, field) => findPhoto(fileName), // { asset, width, height }, or undefined
  },
})

const result = await engine.layout({
  design: parsed.value,
  row: sampleRow(parsed.value), // field key → value
  system: { shortId: 'K7QX-2M9D', issueDate: new Date(), expiryDate: null },
  sample: true, // verify QR codes draw SAMPLE_VERIFY_URL; otherwise pass verifyUrl
  outlines: true, // add glyph outlines for the canvas painter
})
if (result.ok) {
  const { scene, report } = result.value
}
```

| Export                                                       | Use                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `parseDesign(json)`                                          | Strict validation of design format v1. Returns `Result` with `code` and `path`. |
| `createLayoutEngine(services)`                               | One engine per worker or batch. Fonts and shaped faces stay cached across rows. |
| `engine.layout(request)`                                     | `Result<{ scene, report }>`. Fails only on caller errors (see codes below).     |
| `loadHarfBuzzShaper(loader?)`                                | Imports harfbuzzjs (or calls your loader) and returns a `Shaper`.               |
| `resolveTextSpans`, `resolveRunsText`, `formatDate`          | Run resolution, also useful in the studio.                                      |
| `sampleRow(design)`                                          | The preview row from each field's `sample`.                                     |
| `qrMatrix(text)`                                             | QR modules at level M.                                                          |
| `checkFontData(bytes)`                                       | Checks an upload is a single TTF or OTF before it is stored.                    |
| `contrastRatio`, `isHexColor`, `isAssetHash`, `isFontFamily` | Checks the studio can reuse.                                                    |
| `mmToPx`, `attachRecordToPdf`, `savePdfWithRecord`           | Unchanged.                                                                      |

Two narrow entries for workers and apps:

- `@certinova/render/layout`: `createLayoutEngine`, `loadHarfBuzzShaper`, `recordInputs` and
  `SAMPLE_VERIFY_URL` without the painters, so a worker that imports it does not bundle pdf-lib,
  fontkit or pdf.js (a test walks its imports).
- `@certinova/render/record`: `@certinova/record` with `embedInPng`, `extractFromPng` and
  `extractFromPdf`, for apps that depend on render only.

`recordInputs(design, row)` is the `report.record` of a layout, without running layout.

Error codes (`RenderErrorCode`) are stable. `parseDesign` returns the `design_*` codes.
`engine.layout` fails with `verify_url_missing` (a visible verify QR, not `sample`, no `verifyUrl`)
or `qr_data_too_long`. Everything else (overflow, missing glyphs, fonts or photos) is reported, not
failed.

### Rules the engine applies

- **Runs.** Field values come from `row` (a missing key is empty). Dates use the UTC calendar date
  of the `Date` and English month names. The default date format is `d MMMM yyyy`. An empty value
  draws nothing; an element whose text is empty draws nothing.
- **Transform.** `upper`, `lower` and `title` use the `en-US` case mapping. Title case starts a word
  after any character that is not a letter, mark, digit or apostrophe. Devanagari has no case and
  passes through.
- **Itemisation.** Text splits by run style and Unicode script. Common and inherited characters
  join the run before them. Each item is shaped with the element's `lang`; HarfBuzz guesses the
  script.
- **Fallback.** A cluster that shapes to glyph 0 is shaped again with the fallback for its script
  (`noto-sans-devanagari` for Devanagari, `noto-sans` for the rest) at the same weight and slant.
  Spaces between two missing clusters go with them.
- **Fonts.** An unknown bundled family, a missing or invalid uploaded font, or an italic the family
  lacks is replaced and reported in `substitutions`. Variable fonts get `wght` set to the requested
  weight, clamped to the axis. Other axes (`opsz`, `wdth`) stay at their defaults.
- **Lines.** `\n` is a hard break in every fit mode. Wrap modes break at whitespace (not NBSP) and
  split a word wider than the box at grapheme boundaries (`Intl.Segmenter`). Trailing whitespace is
  not part of a line.
- **Fit.** `shrink` and `wrap-shrink` try `size` first, then binary-search sizes `minSize + k ×
0.25` pt for the largest that fits. Text fits when every line is within the box width, the lines
  (count × `lineHeight` × size) are within the box height, and the count is within `maxLines`.
  Otherwise the text is drawn at `minSize` (or `size` for `none` and `wrap`) and the element is in
  `report.overflows`. Nothing is clipped or dropped.
- **Vertical metrics.** Each line box is `lineHeight × size` tall. The baseline sits at half-leading
  plus the ascender of the element's style font (hhea/OS/2 via HarfBuzz).
- **Letter spacing** goes between clusters, not after the last one on a line.
- **QR.** Level M. The box includes a 4-module quiet zone (`QR_QUIET_ZONE`).
- **Record inputs.** `report.record.name` is the raw row value of the `role: 'name'` field (null if
  the design has none). `report.record.fields` holds every other field with a non-empty value,
  except fields used by a photo element.

## The scene (display list)

Painters read only this contract. It is plain data: JSON- and structured-clone-safe. Numbers are pt
with the origin at the top-left and y down, unless stated otherwise. Positions are rounded to 0.001
pt. The same input always gives the same scene.

```ts
interface Scene {
  version: 1
  width: number
  height: number
  background: SceneBackground
  ops: SceneOp[] // paint order, first at the bottom
  fonts: Record<string, SceneFont> // every font key used by a GlyphRun
  outlines?: Record<string, Record<number, string>> // only with `outlines: true`
}
```

### Painting rules

1. Start from a white page of `width × height`.
2. Draw `background`:
   - `color`: fill the page.
   - `image`: draw `src` (image pixels) of the asset into `dest` (pt). Parts of the page outside
     `dest` stay white (`contain`).
   - `pdf`: draw page `page` (from 0) of the PDF asset as vector content, its crop box scaled to
     `dest`, which is the whole page.
3. Draw each op in order. For every op:
   - `transform` is an affine matrix `[a, b, c, d, e, f]` that maps a point to
     `(a·x + c·y + e, b·x + d·y + f)`, in the same y-down space. Apply it to everything the op
     draws, including clips. It is `[1, 0, 0, 1, 0, 0]` when the element is not rotated. Rotation
     is clockwise around the element box centre. (Canvas: `ctx.transform(a, b, c, d, e, f)`. PDF:
     convert to y-up page space before `cm`.)
   - `opacity` multiplies the alpha of each fill of the op. It is not a group opacity: where a QR
     code's dark modules cover its light box, both are blended. Canvas `globalAlpha` and a PDF
     ExtGState `ca` both give this.

### `TextOp`

```ts
{ kind: 'text', id, transform, opacity, runs: GlyphRun[] }

interface GlyphRun {
  font: string // key into scene.fonts
  size: number // pt per em
  color: string // #RRGGBB
  lang: 'en' | 'hi' | 'mr'
  baseline: number // absolute y of the line baseline
  text: string // source text of the run, logical order; equals clusters.join('')
  clusters: string[] // source text per shaping cluster, logical order
  glyphs: { id: number; x: number; y: number; c: number }[] // drawing order
}
```

- `id` is the glyph ID in the font instance given by `scene.fonts[font]`, after shaping. Never map
  it back through a cmap.
- `(x, y)` is the absolute pen position of the glyph origin on the baseline, after alignment,
  letter spacing and GPOS offsets. Draw the glyph's outline scaled by `size / unitsPerEm`, y
  flipped, with its origin at `(x, y)`. `y` differs from `baseline` only for glyphs with a vertical
  GPOS offset (PDF: text rise).
- `c` indexes `clusters`. Several glyphs can share a cluster (a conjunct, a reph) and drawing order
  can differ from text order (the i-matra comes first). For PDF ToUnicode, map the glyphs of a
  cluster so their texts join to the cluster text (the spike's "distribute" mapping), and wrap each
  run in `/Span << /ActualText (text) >>`.
- Runs are split by line, font instance and colour. All runs of one element have the same `size`.
- The PDF painter computes TJ adjustments from consecutive `x` values and the instance's advance
  widths. Advances already include kerning and letter spacing.

```ts
interface SceneFont {
  source: { kind: 'bundled'; family: string; path: string } | { kind: 'asset'; sha256: string }
  variations: Record<string, number> // e.g. { wght: 600 }; empty = default instance
  unitsPerEm: number
  trueType: boolean // false = CFF outlines (PDF: CIDFontType0 with FontFile3)
}
```

Font keys look like `bundled:inter/inter.ttf?wght=600` or `asset:<sha256>?wght=400`. Two keys with
the same source and different `variations` are different instances: shape metrics, outlines and
advance widths must come from the instance (`fontkit` `getVariation`, HarfBuzz `setVariations`).
Bundled bytes come from `@certinova/fonts` (`fontFileUrl` for `source.path`), uploaded ones from
the asset store.

`outlines[fontKey][glyphId]` is SVG path data in font units with y up, for each glyph the scene
uses. With it, the canvas painter needs no HarfBuzz: `new Path2D(d)` then
`translate(x, y); scale(size / upem, -size / upem); fill(path)`.

### `ImageOp` (images and photos)

```ts
{ kind: 'image', id, transform, opacity, asset: string, src: Rect, dest: Rect, radius: number }
```

Draw the `src` rectangle of the image (in image pixels) into `dest` (pt). If `radius > 0`, clip to
`dest` with rounded corners of that radius first (it never exceeds half the shorter side, so it
can be a circle). For images `asset` is the SHA-256; for photos it is the key the photo resolver
returned.

### `QrOp`

```ts
{ kind: 'qr', id, transform, opacity, box: Rect, dark, light: string | null,
  x: number, y: number, moduleSize: number, matrix: string[] }
```

If `light` is not null, fill `box` with it. Then fill each module where `matrix[row][col] === '1'`
with `dark`, as the square at `(x + col × moduleSize, y + row × moduleSize)` with side
`moduleSize`. Draw adjacent modules without seams (one path, or fill with no anti-aliasing gaps).

### `LayoutReport`

| Field           | Content                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `overflows`     | `{ elementId, size }`: text that does not fit, and the size it was drawn at.                                        |
| `fallbacks`     | `{ elementId, characters, font }`: characters drawn with a fallback; `font: null` = no font has them.               |
| `substitutions` | `{ elementId, requested, used, reason }`: `unknown-family`, `italic-unavailable`, `asset-missing`, `asset-invalid`. |
| `missingPhotos` | `{ elementId, field, value }`: rows without a photo. The box stays empty.                                           |
| `missingAssets` | `{ elementId, asset }`: images not found. `elementId: null` is the page background (drawn white).                   |
| `record`        | `{ name, fields }` for `packages/record`.                                                                           |

## Loading HarfBuzz and fonts

harfbuzzjs compiles its wasm when it is imported (top-level `await`). `loadHarfBuzzShaper()` does a
dynamic `import('harfbuzzjs')`, so nothing loads until the first layout.

- **Node** (tests, scripts): harfbuzzjs reads `harfbuzz.wasm` from its package folder. Use
  `createNodeFontSource()` from `@certinova/fonts/node`, which reads the TTF files from disk.
- **Browser and workers** (Vite): harfbuzzjs locates the wasm with
  `new URL('harfbuzz.wasm', import.meta.url)`. Vite rewrites that to an emitted asset in builds and
  serves it in dev, with no config. Use `createWebFontSource()` from `@certinova/fonts`, which
  fetches each font file from its asset URL on first use.
- To load harfbuzzjs another way, pass a loader: `loadHarfBuzzShaper(async () => myHarfBuzzModule)`.
  harfbuzzjs 1.6.4 does not accept a custom wasm URL, so a different wasm location means a
  different module.

The shaper caches one HarfBuzz face per font file and one font per variation, and the engine
caches resolved fonts. Drop the engine and the shaper to release them.

## Canvas painter

`@certinova/render/canvas` draws a scene on a `CanvasRenderingContext2D` or
`OffscreenCanvasRenderingContext2D`, in windows and workers. Loading is async and painting is
sync, so the studio can repaint on every frame and an export loop never waits inside a paint.

```ts
import { createResourceLoaders, paintScene, prepareResources } from '@certinova/render/canvas'

// One per studio session, export batch or worker: decoded images and PDF rasters stay cached.
const loaders = createResourceLoaders({
  asset: async (key) => store.read(key), // { bytes, mime } or undefined
})

const resources = await prepareResources(scene, loaders, devicePixelRatio * zoom)
paintScene(ctx, scene, resources, {
  scale: devicePixelRatio * zoom,
  view: [1, 0, 0, 1, panX, panY],
})
// resources.missing lists asset keys that failed; they draw nothing.
await loaders.dispose() // when done: closes bitmaps, destroys pdf.js documents and its worker
```

| Export                                     | Use                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `paintScene(ctx, scene, resources, opts?)` | Sync. `scale` = device px per pt (default 1); `view` = a matrix in device px applied after it; `glyphs` = a path cache.  |
| `prepareResources(scene, loaders, scale)`  | Async, never rejects. Returns `{ images, templates, missing }`. `scale` includes any zoom: it picks the PDF raster size. |
| `createResourceLoaders({ asset, pdf? })`   | Caching loaders: `createImageBitmap` for images, pdf.js for PDF templates. Or pass your own `ResourceLoaders`.           |
| `decodeImage(bytes, mime)`                 | Bytes to `ImageBitmap` (EXIF orientation applied). PNG, JPEG, WebP; not SVG.                                             |
| `renderToCanvas`, `renderToPng`            | A new `OffscreenCanvas` of `ceil(size × scale)` px; PNG bytes, with `recordUrl` stored as the record's iTXt chunk.       |
| `PNG_SCALES`                               | `screen` 1, `retina` 2, `print` 300/72 (300 dpi: 3508 × 2480 px for A4).                                                 |
| `GlyphPathCache`                           | Path2D per font key and glyph ID. The default cache is shared and holds 4,096 to 8,192 glyphs.                           |

How it paints:

- The context's current transform and alpha are kept and composed with, and restored afterwards.
  The page is clipped to `width × height` and painted white first.
- **Text** fills `new Path2D(outlines[font][id])`, cached, with the op matrix times
  `translate(x, y) · scale(k, −k)`, `k = size / unitsPerEm`. No `fillText`, so the preview has the
  PDF's glyphs and positions. A scene laid out without `outlines: true` draws no text.
- **Opacity** sets `globalAlpha` for each fill of the op, as the painting rules above say.
- **Images** use `drawImage(src → dest)` and a `roundRect` clip when `radius > 0`.
- **QR** dark modules are merged into horizontal runs and filled as one path. When the full matrix
  keeps rectangles axis-aligned (no rotation or a quarter turn), edges are rounded to device pixels:
  crisp modules, no seams. Small codes still need about 3 device px per module for decoders such as
  jsQR, so preview a long verify URL at 2× before judging it.
- A missing resource, or one that throws (a closed `ImageBitmap`), draws nothing. Painting never
  throws.

### PDF templates and pdf.js

pdf.js rasterises the template page into `dest` (its crop box stretched, page `/Rotate` applied as
pdf.js does). Rasters are cached per (asset, page, raster size); the size comes from the scale
rounded up to a power of √2, capped at `MAX_TEMPLATE_PIXELS` (4096², the iOS Safari canvas limit).
Pages render with intent `print` (no `requestAnimationFrame`, so background tabs do not stall) and
without annotations, which matches embedding the page content in the PDF.

- **Lazy.** `pdfjs-dist` (about 1 MB) is imported with `import()` the first time a scene has a PDF
  background. `loaders.pdfLoaded` tells whether that happened. Pass `pdf.load` to supply the module
  another way.
- **Worker script.** By default `GlobalWorkerOptions.workerSrc` is set, if empty, to
  `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`. Vite resolves the bare
  specifier and emits the file as an asset, in dev and builds, with no config. Other bundlers:
  pass `pdf.workerSrc`, or `pdf.workerPort` (a `Worker` already running that script, for example
  `new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' })`).
- **On the main thread** pdf.js starts its worker itself and falls back to parsing on the main
  thread if it cannot. Fonts load through FontFace and pages render into a `<canvas>`.
- **In a Web Worker** pdf.js 6.5 cannot start its worker (it checks the URL against
  `window.location`), so the rasteriser starts it as a nested module worker and hands it over as
  the port (Chromium, Firefox, Safari 15.5+). If it is not ready within 10 s, pdf.js parses in the
  calling worker; it then posts one stray `{ action: 'ready' }` message to the parent, which the
  parent should ignore. There is no document, so the rasteriser passes pdf.js an `OffscreenCanvas`
  factory, draws glyphs as paths (`disableFontFace`) and skips SVG filters (transfer functions
  and luminosity soft masks render without them).
- **Data files.** Non-embedded standard fonts (Helvetica and the like) draw in both cases with
  pdf.js 6.5. For CJK CMaps, JPEG 2000 / ICC wasm or exact standard font glyphs, copy
  `pdfjs-dist/cmaps`, `wasm`, `iccs` or `standard_fonts` to static hosting and pass `pdf.cMapUrl`,
  `pdf.wasmUrl`, `pdf.iccUrl` or `pdf.standardFontDataUrl` (folder URLs with a trailing slash).

### PNG export

`renderToPng(scene, resources, scale, { recordUrl })` returns PNG bytes from
`OffscreenCanvas.convertToBlob`, and stores the verify URL with `embedInPng` from
`@certinova/record/png`. Prepare resources at the same scale. The PNG has no `pHYs` chunk, so
viewers assume 72 or 96 dpi; the pixel size is what matters for print.

## PDF painter

`@certinova/render/pdf` writes scenes as vector PDF pages with pdf-lib. It runs in Node, browsers
and workers (no Node APIs). Text stays real text: own Type0 fonts, subset per document, with
ToUnicode and ActualText so copy, search and screen readers get the source string.

```ts
import { createPdfDocument, renderPdf } from '@certinova/render/pdf'

const resources = {
  fonts: { bundled: createWebFontSource(), assets: loadFontBytes }, // the engine's FontProvider
  assets: async (key) => store.read(key), // { bytes, mime } for images, photos and templates
}

// One certificate, with its signed record:
const result = await renderPdf(scene, resources, { record: verifyUrl })
if (result.ok) download(result.value)

// Many certificates in one file: fonts, images and template pages are embedded once.
const pdf = await createPdfDocument(resources, { title: 'Workshop' })
for (const scene of scenes) {
  const added = await pdf.addPage(scene) // Result; a failed page is not added
}
const bytes = await pdf.save()
```

| Export                                    | Use                                                                                           |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| `renderPdf(scene, resources, options?)`   | One scene → `Result<Uint8Array>`. Options: `PdfMetadata` plus `record`.                       |
| `createPdfDocument(resources, metadata?)` | A builder. `addPage(scene)` → `Result<void>`, in call order; `pageCount`; `save({ record })`. |
| `PdfResources`                            | `fonts`: a `FontProvider` (bundled `FontSource` + uploaded `FontAssetLoader`); `assets`.      |
| `PdfAssetLoader`                          | `(key) => Promise<{ bytes, mime } \| undefined>`, by the scene's asset key.                   |
| `PdfMetadata`                             | `title`, `author`, `producer` (default `CertiNova`), `date` (creation and modification).      |

`addPage` fails with `font_missing` (no bytes for a scene font, or a key missing from
`scene.fonts`), `font_format_unsupported`, `asset_missing`, `image_format_unsupported` (not PNG or
JPEG, or bytes that do not match the MIME type) or `pdf_template_invalid` (not a PDF, no such page,
unreadable). `save` can be called once; it throws `TypeError` for a `record` that is not a verify
URL.

- **Fonts.** One Type0 font (Identity-H) per font key per document, named `ABCDEF+PostScriptName`
  (the tag is a hash of the subset). CIDs are our own, one per (glyph ID, text) pair, so the same
  glyph can map to different text in different clusters. TrueType: CIDFontType2, a fontkit 3
  subset by glyph ID as `FontFile2`, plus `CIDToGIDMap`. Variable fonts are instanced first with
  fontkit `getVariation(scene.fonts[key].variations)`, so widths and outlines match the shaped
  instance.
- **CFF (OTF).** Supported: CIDFontType0 with a CID-keyed CFF subset as `FontFile3`
  (`/CIDFontType0C`), CID = glyph index. A glyph used with two texts is stored twice. Tested with
  Source Serif 4 OTF. CFF2 (variable OpenType) fails with `font_format_unsupported`.
- **Text.** Each run is `/Span <</ActualText …>> BDC BT … ET EMC`. TJ numbers move the pen from the
  W advance to the scene's next `x`; text rise places glyphs whose `y` differs from the baseline.
  Glyph text uses the "distribute" mapping; a glyph beyond its cluster's code points (Noto draws
  ई and ऐ as two glyphs) maps to U+2060 WORD JOINER, which pdf.js skips and poppler and Acrobat
  replace with the ActualText.
- **Ops.** One `1 0 0 -1 0 height cm` turns the y-down scene into PDF space. Each op runs in
  `q … Q` with its `transform`; `opacity` below 1 sets an ExtGState with `ca` (shared per value).
  Images are clipped to `dest` (a rounded rectangle when `radius > 0`) and placed so `src` lands on
  `dest`; JPEGs are turned by their EXIF orientation, as browsers show them, so `src` is in upright
  pixels. QR codes are the light box, then one path of merged horizontal module runs.
- **Backgrounds.** A colour other than white fills the page. A PDF template page is embedded once
  as a form XObject (vector, its crop box) and scaled to `dest` after its `/Rotate`, as viewers and
  the canvas painter show it. A template page with no content draws nothing.
- **Records.** `record` stores the verify URL with `attachRecordToPdf` (XMP and Info), and the file
  is saved without object streams (`RECORD_PDF_SAVE_OPTIONS`). One record per file: the extractor
  rejects files with conflicting records, so combined PDFs normally have none.
- **Deterministic.** The same scenes, resources and options give the same bytes: no dates unless
  `date` is given, no file ID, resource names `F1`/`X1`/`GS1` per page, and resources are loaded one
  after another so object numbers do not depend on loader timing.
- **Speed.** 500 one-page Devanagari certificates into one PDF: about 1.1 s to paint and save
  (after 1.3 s of layout), about 4.9 KB per page, mostly the QR code (Node 24, a laptop).

## Tests

```sh
pnpm test                # Node
pnpm test:browser        # headless Chromium: wasm and fonts over HTTP, both painters, golden images
pnpm test:golden         # only the golden-image tests
pnpm test:golden:update  # rewrite the golden baselines (or UPDATE_GOLDEN=1 pnpm test:golden)
```

The browser tests need Chromium once: `pnpm exec playwright install chromium` in this folder. From
the repository root, `pnpm test:browser` runs the browser tests of every package one after another.

The PDF tests also check rasters with poppler's `pdftoppm` when it is installed. The CFF tests use
Source Serif 4 Regular OTF from [adobe-fonts/source-serif](https://github.com/adobe-fonts/source-serif)
(`src/pdf/testing/fixtures`, OFL). The CFF2 refusal is tested with that font's table directory
retagged `CFF2`; set `CERTINOVA_OTF_DIR` to a folder with `SourceSerif4Variable-Roman.otf` (1.9 MB,
not committed) to also test the real variable font.

### Golden images

`src/golden` lays out twelve fixture designs (`fixtures.ts`) and checks both painters against
each other and against committed baselines, at 2 device px per pt:

| Fixture                                          | Covers                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| `latin-serif-shrink`                             | Source Serif 4 semibold, `shrink` fit                                      |
| `deva-noto-sans`, `deva-tiro`, `deva-mukta-bold` | क्षत्रिय त्र्यंबक श्री कृष्ण मार्किट (conjuncts, reph, i-matra) in three fonts      |
| `mixed-fallback`                                 | "Priya प्रिया Sharma" in Inter, Devanagari from the fallback font           |
| `wrap-mixed-runs`                                | `wrap`, runs with colour, weight and family changes, letter spacing, upper |
| `rotation-opacity`                               | 30° text and −12° image at opacity 0.5                                     |
| `images-and-photo`                               | image `cover` and `contain`, JPEG photo clipped to a circle                |
| `qr-codes`                                       | verify QR (sample URL) and plain QR with no light colour                   |
| `pdf-template`, `pdf-template-rotate-90`         | PDF template background, one page with `/Rotate 90`                        |
| `marathi`                                        | `lang: 'mr'` text, eyelash ra                                              |

The images and the template PDF are drawn in the test (`assets.ts`), so the only binaries are the
baselines. For each fixture:

1. **Canvas vs PDF.** The canvas painter renders the scene. The PDF painter writes the same scene
   and pdf.js rasterises the page in the same browser, with `disableFontFace` so glyphs are filled
   as paths as the canvas painter does. The two must match.
2. **Baseline.** The canvas render must match `src/golden/baselines/<fixture>.png`.

The two QR codes must also decode with jsQR from both renders.

**Tolerance.** Rasterisers place edges up to a pixel apart and blend them differently. A pixel
passes when each channel is within 32 of the range that channel spans in the 3 × 3 block around it
in the other image, so a blended edge matches the crisp edge beside it. A fixture passes with at
most 10 failing pixels. Every fixture measures 0 today, canvas against PDF and against its
baseline. A 1 pt glyph shift, a wrong glyph, or a missing photo, image or QR code gives at least
35 failing pixels, and tests that build those defects check that both comparisons fail. Shifts
of 0.5 pt or less are below what this catches at 2 px per pt.

The test prints the measured numbers and writes them to `.golden-output/report.txt`. A failing
fixture also writes its renders and a diff (failing pixels in red) to `.golden-output/`, which is
gitignored.

**Updating baselines.** After a change that is meant to alter rendering, run
`pnpm test:golden:update`, look at the changed PNGs and commit them. A missing baseline fails the
test with a hint to run it. The baselines are about 390 KB.

### CI

`.github/workflows/ci.yml` has two jobs. `check` installs poppler-utils (so the `pdftoppm` test
runs) and runs lint, format, typecheck, the Node tests and the build. `browser` runs
`pnpm test:browser` for record, storage and render. It caches `~/.cache/ms-playwright` by the
Playwright version in the lockfile and installs Chromium with its system packages on a cache miss,
or only the system packages on a hit. When it fails, `.golden-output` is uploaded as the
`golden-output` artifact.

Third-party licences: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
