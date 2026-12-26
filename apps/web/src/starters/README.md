# Starter designs

Ready-made designs for the new-design gallery. Each one is a design format v1 document
([FORMAT.md](../../../../packages/render/FORMAT.md)) on a vector PDF template.

```ts
import { STARTERS } from '@/starters/index.ts'

const starter = STARTERS[0]
const bytes = new Uint8Array(await (await fetch(starter.template)).arrayBuffer())
const sha256 = await storeAsset(bytes, 'application/pdf') // the asset store's key
const design = starter.createDocument(sha256)
```

```ts
interface Starter {
  id: string // stable, kebab-case
  name: string
  description: string // one sentence for the gallery card
  paper: { size: 'A4' | 'Letter'; orientation: 'landscape' | 'portrait'; width; height } // pt
  template: URL // new URL('./templates/<id>.pdf', import.meta.url)
  createDocument(templateSha256: string): DesignDocument
}
```

| ID                      | Paper            | Fonts                                                            | Fields                                       |
| ----------------------- | ---------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| `classic-participation` | A4 landscape     | Cinzel, Pinyon Script, Source Serif 4, Inter                     | name, event                                  |
| `modern-completion`     | Letter landscape | Montserrat, Inter                                                | name, course                                 |
| `formal-achievement`    | Letter landscape | Cinzel, Playfair Display, Cormorant Garamond, EB Garamond, Inter | name, achievement                            |
| `workshop-training`     | A4 landscape     | Raleway, Lora                                                    | name, course, hours, dates, location         |
| `internship-letter`     | A4 portrait      | Inter, Source Serif 4                                            | name, role, department, start-date, end-date |
| `hindi-bilingual`       | A4 landscape     | Rozha One, Noto Serif Devanagari, Cinzel, Lora, Inter            | name, event                                  |
| `minimal-photo`         | Letter landscape | Inter                                                            | name, photo, programme, cohort               |
| `winner-rank`           | A4 landscape     | Cinzel, Great Vibes, Cormorant Garamond, Inter                   | name, rank, event                            |

Every starter has a `verify` QR code; most also print the short ID and the issue date. Signatory
names and designations are plain text for the user to edit, and a signature image goes above the
line in the template.

## Templates

The PDFs in `templates/` hold only vector artwork: borders, ornaments, rules, bands and seals. All
text is in the design, so it stays editable and pdf.js never has to draw a PDF font. Each file is
a few KB. To change the artwork, edit `apps/web/scripts/starters/artwork.ts` and run from the
repository root:

```sh
node apps/web/scripts/starters/build.ts
```

Node 24 runs the TypeScript directly. The output is deterministic, so an unchanged artwork gives
the same bytes.

## Tests

`starters.test.ts` parses every design, lays it out with the sample values and with long Latin and
Devanagari names (no overflow, no font substitution), and renders it to PDF. To look at the
renders, write them to a folder and rasterise them:

```sh
STARTERS_PREVIEW_DIR=/tmp/starters pnpm --filter @certinova/web exec vitest run src/starters
pdftoppm -png -r 90 /tmp/starters/classic-participation.pdf /tmp/starters/classic-participation
```
