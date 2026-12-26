import type { BundledFamily, BundledFontFile, FontScript } from './types.ts'

function variable(path: string, bytes: number, min: number, max: number, italic = false) {
  return { path, bytes, weight: { min, max }, italic, variable: true } satisfies BundledFontFile
}

function fixed(path: string, bytes: number, weight: number, italic = false) {
  return { path, bytes, weight: { min: weight, max: weight }, italic, variable: false }
}

function family(
  id: string,
  name: string,
  category: BundledFamily['category'],
  scripts: readonly FontScript[],
  files: readonly BundledFontFile[],
): BundledFamily {
  return { id, name, category, scripts, files, license: 'OFL-1.1', licenseFile: `${id}/OFL.txt` }
}

export const BUNDLED_FAMILIES: readonly BundledFamily[] = [
  family(
    'noto-sans',
    'Noto Sans',
    'sans',
    ['deva', 'latn'],
    [variable('noto-sans/noto-sans.ttf', 2049096, 100, 900)],
  ),
  family(
    'noto-sans-devanagari',
    'Noto Sans Devanagari',
    'sans',
    ['deva', 'latn'],
    [variable('noto-sans-devanagari/noto-sans-devanagari.ttf', 641944, 100, 900)],
  ),
  family(
    'noto-serif-devanagari',
    'Noto Serif Devanagari',
    'serif',
    ['deva', 'latn'],
    [variable('noto-serif-devanagari/noto-serif-devanagari.ttf', 757692, 100, 900)],
  ),
  family(
    'tiro-devanagari-hindi',
    'Tiro Devanagari Hindi',
    'serif',
    ['deva', 'latn'],
    [fixed('tiro-devanagari-hindi/tiro-devanagari-hindi-regular.ttf', 423224, 400)],
  ),
  family(
    'mukta',
    'Mukta',
    'sans',
    ['deva', 'latn'],
    [fixed('mukta/mukta-regular.ttf', 432248, 400), fixed('mukta/mukta-bold.ttf', 418416, 700)],
  ),
  family(
    'hind',
    'Hind',
    'sans',
    ['deva', 'latn'],
    [fixed('hind/hind-regular.ttf', 299532, 400), fixed('hind/hind-semibold.ttf', 281940, 600)],
  ),
  family(
    'poppins',
    'Poppins',
    'sans',
    ['deva', 'latn'],
    [
      fixed('poppins/poppins-regular.ttf', 160316, 400),
      fixed('poppins/poppins-semibold.ttf', 157312, 600),
      fixed('poppins/poppins-bold.ttf', 155996, 700),
    ],
  ),
  family(
    'rozha-one',
    'Rozha One',
    'display',
    ['deva', 'latn'],
    [fixed('rozha-one/rozha-one-regular.ttf', 322828, 400)],
  ),
  family('inter', 'Inter', 'sans', ['latn'], [variable('inter/inter.ttf', 876576, 100, 900)]),
  family(
    'source-serif-4',
    'Source Serif 4',
    'serif',
    ['latn'],
    [variable('source-serif-4/source-serif-4.ttf', 1209508, 200, 900)],
  ),
  family(
    'eb-garamond',
    'EB Garamond',
    'serif',
    ['latn'],
    [variable('eb-garamond/eb-garamond.ttf', 851176, 400, 800)],
  ),
  family(
    'playfair-display',
    'Playfair Display',
    'display',
    ['latn'],
    [
      variable('playfair-display/playfair-display.ttf', 300724, 400, 900),
      variable('playfair-display/playfair-display-italic.ttf', 278688, 400, 900, true),
    ],
  ),
  family(
    'montserrat',
    'Montserrat',
    'sans',
    ['latn'],
    [variable('montserrat/montserrat.ttf', 744936, 100, 900)],
  ),
  family(
    'great-vibes',
    'Great Vibes',
    'script',
    ['latn'],
    [fixed('great-vibes/great-vibes-regular.ttf', 457588, 400)],
  ),
  family(
    'dancing-script',
    'Dancing Script',
    'script',
    ['latn'],
    [variable('dancing-script/dancing-script.ttf', 133636, 400, 700)],
  ),
  family(
    'open-sans',
    'Open Sans',
    'sans',
    ['latn'],
    [
      variable('open-sans/open-sans.ttf', 532636, 300, 800),
      variable('open-sans/open-sans-italic.ttf', 583992, 300, 800, true),
    ],
  ),
  family(
    'lato',
    'Lato',
    'sans',
    ['latn'],
    [fixed('lato/lato-regular.ttf', 656568, 400), fixed('lato/lato-bold.ttf', 656544, 700)],
  ),
  family(
    'raleway',
    'Raleway',
    'sans',
    ['latn'],
    [
      variable('raleway/raleway.ttf', 312352, 100, 900),
      variable('raleway/raleway-italic.ttf', 318476, 100, 900, true),
    ],
  ),
  family(
    'cormorant-garamond',
    'Cormorant Garamond',
    'serif',
    ['latn'],
    [
      variable('cormorant-garamond/cormorant-garamond.ttf', 1195560, 300, 700),
      variable('cormorant-garamond/cormorant-garamond-italic.ttf', 715644, 300, 700, true),
    ],
  ),
  family(
    'libre-baskerville',
    'Libre Baskerville',
    'serif',
    ['latn'],
    [
      variable('libre-baskerville/libre-baskerville.ttf', 171900, 400, 700),
      variable('libre-baskerville/libre-baskerville-italic.ttf', 167456, 400, 700, true),
    ],
  ),
  family(
    'lora',
    'Lora',
    'serif',
    ['latn'],
    [
      variable('lora/lora.ttf', 212196, 400, 700),
      variable('lora/lora-italic.ttf', 221232, 400, 700, true),
    ],
  ),
  family(
    'cinzel',
    'Cinzel',
    'display',
    ['latn'],
    [variable('cinzel/cinzel.ttf', 125468, 400, 900)],
  ),
  family(
    'pinyon-script',
    'Pinyon Script',
    'script',
    ['latn'],
    [fixed('pinyon-script/pinyon-script-regular.ttf', 151412, 400)],
  ),
  family(
    'parisienne',
    'Parisienne',
    'script',
    ['latn'],
    [fixed('parisienne/parisienne-regular.ttf', 61248, 400)],
  ),
  family('allura', 'Allura', 'script', ['latn'], [fixed('allura/allura-regular.ttf', 246632, 400)]),
]

/** Family used for characters the chosen font lacks, per script. */
export const SCRIPT_FALLBACKS: Readonly<Record<FontScript, string>> = {
  latn: 'noto-sans',
  deva: 'noto-sans-devanagari',
}

const byId = new Map(BUNDLED_FAMILIES.map((entry) => [entry.id, entry]))

export function getBundledFamily(id: string): BundledFamily | undefined {
  return byId.get(id)
}
