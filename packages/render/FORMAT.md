# Design format v1

A design is one JSON document. The storage package keeps it in `designs.document` and
`design_versions.document`. The render engine reads it to draw a preview on canvas and a
certificate in PDF or PNG. The studio (P4) edits it.

## Rules

- **Units:** PDF points (1 pt = 1/72 inch). Origin at the top-left of the page. `y` grows down.
- **Order:** `elements` is the paint order. The first element is at the bottom.
- **Assets:** templates, images and uploaded fonts are referenced by the SHA-256 (hex) of their
  bytes, the same key as `asset_blobs.sha256`.
- **Colours:** `#RRGGBB`. Opacity is a separate number from 0 to 1.
- **IDs:** element and field IDs are short random strings, unique inside the design.
- **Unknown keys:** the validator rejects them, so old apps never drop data silently.

## Document

```ts
interface DesignDocument {
  format: 'certinova.design'
  v: 1
  page: Page
  fields: Field[]
  elements: Element[]
}

interface Page {
  width: number // pt, for example 841.89 for A4 landscape
  height: number // pt
  background: Background
}

type Background =
  | { kind: 'color'; color: string }
  | { kind: 'image'; asset: string; fit: 'cover' | 'contain' | 'stretch' }
  | { kind: 'pdf'; asset: string; page: number } // drawn as vector, page index from 0
```

## Fields

Fields are the placeholders of a design. A recipient list is matched to them by column (P5.4).

```ts
interface Field {
  key: string // stable, used in text runs and in the record
  label: string // shown in the studio and as the column hint
  role?: 'name' // at most one field has role 'name'
  sample?: string // value for the studio preview when no list is loaded
}
```

The record (`packages/record`) takes the `name` field as `n` (or `h` + `s` in privacy mode). All
other non-empty field values go into `f`, keyed by `key`, except fields used by a photo element:
a photo file name means nothing to a verifier and only makes the QR code denser.

## Elements

All elements share a box and a few flags.

```ts
interface Base {
  id: string
  name: string // layer name in the studio
  x: number
  y: number
  width: number
  height: number
  rotation: number // degrees, clockwise, around the box centre
  opacity: number
  locked: boolean
  hidden: boolean
  group?: string // elements with the same group move together
}

type Element = TextElement | QrElement | ImageElement | PhotoElement
```

### Text

One type covers fixed text, a column value and mixed text such as
"This certifies that {name} completed {course}".

```ts
interface TextElement extends Base {
  type: 'text'
  runs: Run[]
  style: TextStyle
  align: 'left' | 'center' | 'right'
  valign: 'top' | 'middle' | 'bottom'
  fit: 'none' | 'shrink' | 'wrap' | 'wrap-shrink'
  minSize: number // pt, the smallest size shrink may use
  maxLines?: number // only for wrap and wrap-shrink
  lang: 'en' | 'hi' | 'mr' // passed to the shaper; Marathi and Hindi differ in some fonts
}

type Run =
  | { text: string; style?: RunStyle }
  | { field: string; style?: RunStyle } // Field.key
  | { system: 'short-id' | 'issue-date' | 'expiry-date'; format?: DateFormat; style?: RunStyle }

interface TextStyle {
  font: FontRef
  size: number // pt
  color: string
  lineHeight: number // multiple of size, for example 1.2
  letterSpacing: number // pt
  transform: 'none' | 'upper' | 'lower' | 'title'
}

// A run may change weight, slant, colour or family. It may not change size.
type RunStyle = Partial<Pick<TextStyle, 'color'>> & { font?: Partial<FontRef> }

interface FontRef {
  family: string // 'bundled:<id>' or 'asset:<sha256>'
  weight: number // 100 to 900
  italic: boolean
}

type DateFormat = 'd MMMM yyyy' | 'MMMM d, yyyy' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd'
```

- **Fit:**
  - `none` draws at `size` and reports overflow.
  - `shrink` keeps one line and lowers the size down to `minSize`.
  - `wrap` breaks lines inside the box and reports overflow when the lines are taller than the box.
  - `wrap-shrink` wraps first, then shrinks until the text fits.
- **Overflow:** if text still does not fit at `minSize`, the engine reports overflow for that row.
  The studio shows the warning (P4.4) and the generator lists the rows (P6).
- **Missing glyphs:** a character the chosen font lacks falls back to the bundled Noto font for its
  script, for example Devanagari. The engine reports each fallback so the studio can warn.
- **Language:** the studio sets `lang` from the text it sees. The user can change it, for example
  to Marathi.
- **Empty values:** an empty field value draws nothing. Recipient checks (P5.6) stop issue first.

### QR

```ts
interface QrElement extends Base {
  type: 'qr'
  kind: 'verify' | 'plain'
  runs?: Run[] // plain only: the user's own text, which may include fields
  dark: string
  light: string | null // null draws no background behind the code
}
```

- The QR box is always square.
- `verify` draws the signed record URL at generation. Only signed-in owners and admins can issue
  it (ADR 017). In the studio, and on test exports, it draws a sample code.
- `plain` is allowed on every platform.
- Error correction is level M.
- The engine refuses a light colour as `dark` (contrast below 3:1), so the code stays readable.

### Image

```ts
interface ImageElement extends Base {
  type: 'image'
  asset: string
  fit: 'contain' | 'cover' | 'stretch'
}
```

Logos and signatures are images.

Image and template assets are PNG, JPEG or PDF. The studio converts WebP to PNG on upload (P4.1),
because PDF cannot embed WebP.

### Photo

```ts
interface PhotoElement extends Base {
  type: 'photo'
  field: string // Field.key holding the photo file name for each row
  fit: 'contain' | 'cover'
  radius: number // pt, corner radius; half the side gives a circle
}
```

P5.7 matches photo files to rows. A row without a photo leaves the box empty, and the recipient
checks warn.

## Example

```json
{
  "format": "certinova.design",
  "v": 1,
  "page": {
    "width": 841.89,
    "height": 595.28,
    "background": { "kind": "pdf", "asset": "9f2c…", "page": 0 }
  },
  "fields": [
    { "key": "name", "label": "Name", "role": "name", "sample": "प्रिया शर्मा" },
    { "key": "course", "label": "Course", "sample": "Data Science" }
  ],
  "elements": [
    {
      "id": "e1",
      "name": "Name",
      "type": "text",
      "x": 120,
      "y": 250,
      "width": 600,
      "height": 60,
      "rotation": 0,
      "opacity": 1,
      "locked": false,
      "hidden": false,
      "runs": [{ "field": "name" }],
      "style": {
        "font": { "family": "bundled:source-serif-4", "weight": 600, "italic": false },
        "size": 40,
        "color": "#141413",
        "lineHeight": 1.2,
        "letterSpacing": 0,
        "transform": "none"
      },
      "align": "center",
      "valign": "middle",
      "fit": "shrink",
      "minSize": 20,
      "lang": "hi"
    },
    {
      "id": "e2",
      "name": "Verification QR",
      "type": "qr",
      "kind": "verify",
      "x": 700,
      "y": 470,
      "width": 90,
      "height": 90,
      "rotation": 0,
      "opacity": 1,
      "locked": false,
      "hidden": false,
      "dark": "#141413",
      "light": "#FFFFFF"
    }
  ]
}
```

## Published snapshot

When a verifiable batch shows the certificate image on the verify page, the team publishes a
snapshot of its design to the directory. The record's `d` is `SHA-256(snapshot bytes)[0..16]`,
so the bytes must be the same every time for the same design. `@certinova/render/snapshot` builds
and reads them:

```ts
import { buildSnapshot, readSnapshot } from '@certinova/render/snapshot'

const bytes = await buildSnapshot(design, (sha256) => store.read(sha256)) // { bytes, mime }
const read = await readSnapshot(bytes) // { ok, value: { design, assets } } or a failure
```

Layout:

| Bytes | Content                                     |
| ----- | ------------------------------------------- |
| 0–5   | ASCII `CNSNAP`                              |
| 6     | Version, `1`                                |
| 7–    | One deterministic CBOR map (record SPEC §4) |

The map has exactly two keys:

| Key | Value                                                                                     |
| --- | ----------------------------------------------------------------------------------------- |
| `a` | Map from asset SHA-256 (64 lower-case hex) to `{ b: bytes, m: MIME type }`. May be empty. |
| `d` | UTF-8 canonical JSON of the design document: keys sorted, no whitespace.                  |

- **Assets:** the page background (image or PDF template), image elements and uploaded fonts of
  the visible elements (`snapshotAssetKeys`). No more, no fewer.
- **Bundled fonts** are not included. The document names them (`bundled:<id>`, weight, italic), and
  the verify page loads them from the app.
- **Photos** are never included: they belong to one recipient. Photo elements stay in the
  document and draw empty.
- **Reading** checks the header, the canonical CBOR, that the JSON is canonical and a valid design,
  that every asset's bytes hash to its key, and that exactly the needed assets are present.
- **Errors:** `snapshot_invalid`, `snapshot_unsupported_version`, `snapshot_asset_mismatch`,
  `asset_missing`, or a design error.
- A published snapshot is public and cached for a year. Publishing uploaded fonts needs the
  team's confirmation that it may share them.

## Limits

| Item                 | Limit                                  |
| -------------------- | -------------------------------------- |
| Elements             | 200                                    |
| Fields               | 50                                     |
| Characters in a text | 2,000                                  |
| Page side            | 72 to 14,400 pt (1 inch to 200 inches) |

## Not in v1

Shapes and lines, gradients, text on a path, per-run font size, and justified text.
