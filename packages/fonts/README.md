# @certinova/fonts

Fonts that ship with CertiNova, a typed manifest, and loaders. Every font is under the SIL Open Font
License 1.1 and comes from [google/fonts](https://github.com/google/fonts) (`ofl/<family>/`). The
code in this package is AGPL-3.0-only, like the rest of the apps (ADR
[011](../../docs/adr/011-license-agpl-and-mit.md)); the font files keep their own licence.

## Fonts

| ID                      | Name                  | Category | Scripts    | Files                                     | Weights       | Size     |
| ----------------------- | --------------------- | -------- | ---------- | ----------------------------------------- | ------------- | -------- |
| `noto-sans`             | Noto Sans             | sans     | deva, latn | variable (wght, wdth)                     | 100–900       | 2,049 KB |
| `noto-sans-devanagari`  | Noto Sans Devanagari  | sans     | deva, latn | variable (wght, wdth)                     | 100–900       | 642 KB   |
| `noto-serif-devanagari` | Noto Serif Devanagari | serif    | deva, latn | variable (wght, wdth)                     | 100–900       | 758 KB   |
| `tiro-devanagari-hindi` | Tiro Devanagari Hindi | serif    | deva, latn | Regular                                   | 400           | 423 KB   |
| `mukta`                 | Mukta                 | sans     | deva, latn | Regular, Bold                             | 400, 700      | 851 KB   |
| `hind`                  | Hind                  | sans     | deva, latn | Regular, SemiBold                         | 400, 600      | 581 KB   |
| `poppins`               | Poppins               | sans     | deva, latn | Regular, SemiBold, Bold                   | 400, 600, 700 | 474 KB   |
| `rozha-one`             | Rozha One             | display  | deva, latn | Regular                                   | 400           | 323 KB   |
| `inter`                 | Inter                 | sans     | latn       | variable (wght, opsz)                     | 100–900       | 877 KB   |
| `source-serif-4`        | Source Serif 4        | serif    | latn       | variable (wght, opsz)                     | 200–900       | 1,210 KB |
| `eb-garamond`           | EB Garamond           | serif    | latn       | variable (wght)                           | 400–800       | 851 KB   |
| `playfair-display`      | Playfair Display      | display  | latn       | variable (wght), upright and italic       | 400–900       | 579 KB   |
| `montserrat`            | Montserrat            | sans     | latn       | variable (wght)                           | 100–900       | 745 KB   |
| `great-vibes`           | Great Vibes           | script   | latn       | Regular                                   | 400           | 458 KB   |
| `dancing-script`        | Dancing Script        | script   | latn       | variable (wght)                           | 400–700       | 134 KB   |
| `open-sans`             | Open Sans             | sans     | latn       | variable (wght, wdth), upright and italic | 300–800       | 1,117 KB |
| `lato`                  | Lato                  | sans     | latn       | Regular, Bold                             | 400, 700      | 1,313 KB |
| `raleway`               | Raleway               | sans     | latn       | variable (wght), upright and italic       | 100–900       | 631 KB   |
| `cormorant-garamond`    | Cormorant Garamond    | serif    | latn       | variable (wght), upright and italic       | 300–700       | 1,911 KB |
| `libre-baskerville`     | Libre Baskerville     | serif    | latn       | variable (wght), upright and italic       | 400–700       | 339 KB   |
| `lora`                  | Lora                  | serif    | latn       | variable (wght), upright and italic       | 400–700       | 433 KB   |
| `cinzel`                | Cinzel                | display  | latn       | variable (wght)                           | 400–900       | 125 KB   |
| `pinyon-script`         | Pinyon Script         | script   | latn       | Regular                                   | 400           | 151 KB   |
| `parisienne`            | Parisienne            | script   | latn       | Regular                                   | 400           | 61 KB    |
| `allura`                | Allura                | script   | latn       | Regular                                   | 400           | 247 KB   |

Total: 25 families, 36 files, 17.28 MB (17,282,692 bytes) of TTF, plus 25 `OFL.txt` files. Eight
Devanagari families (Noto Sans, the Google Fonts build, also covers Devanagari). Playfair Display,
Open Sans, Raleway, Cormorant Garamond, Libre Baskerville and Lora have italic files; italic
requests for the others draw upright and the render engine reports it. Merriweather was left out
(4.6 MB per variable file) and Roboto Slab is Apache-2.0, not OFL.

Script fallbacks (`SCRIPT_FALLBACKS`): `latn` → `noto-sans`, `deva` → `noto-sans-devanagari`.

Files live in `files/<id>/`, with the family's `OFL.txt` next to them. File names are lower case
without brackets; the fonts themselves are unchanged.

## Use

```ts
import { BUNDLED_FAMILIES, createWebFontSource, matchFont } from '@certinova/fonts'
import { createNodeFontSource } from '@certinova/fonts/node'

const fonts = createWebFontSource() // browsers and workers: fetch from asset URLs
const font = await fonts.load({ family: 'inter', weight: 600, italic: false })
// font: { key, data, family, file, weight, italicMatched } or undefined for an unknown family
```

- Nothing loads until `load` is called. Each file is read once per source, then kept.
- `matchFont` picks the file: the requested slant if the family has it, then the nearest weight
  range (ties: the lighter file up to 500, the heavier above). `weight` is clamped to the file.
- `fontFileUrl(file)` is `new URL('../files/…', import.meta.url)`: a `file:` URL in Node, an
  emitted asset URL in a Vite build.
- `createFontSource(read)` takes any `FontFileReader`, for example one that reads from a cache.

## Add a font

1. Check the licence is OFL-1.1 and the family has TTF files (TrueType outlines, which the PDF
   painter embeds). Prefer one variable file with a `wght` axis over several static files.
2. Download the files and `OFL.txt` from
   `https://raw.githubusercontent.com/google/fonts/main/ofl/<family>/` into `files/<id>/`, named
   in lower case without brackets.
3. Add the family to `BUNDLED_FAMILIES` in `src/manifest.ts`: exact byte size, weight range (the
   `wght` axis min and max for variable files), italic flag and scripts.
4. Add one literal line per file to `URLS` in `src/urls.ts`. Bundlers only see literal URLs.
5. Run `pnpm test`. It checks every file exists with the listed size, has a URL and an `OFL.txt`,
   that weights, slant and scripts match the font's `fvar`, `OS/2` and `cmap` tables (U+0041 for
   `latn`, U+0915 for `deva`), and that the total stays under 18 MB.

Never rename a family `id`: designs store it as `bundled:<id>`.
