// Writes the starter template PDFs. Run from the repository root:
//   node apps/web/scripts/starters/build.ts
import { writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { ARTWORK } from './artwork.ts'

const OUT = new URL('../../src/starters/templates/', import.meta.url)

for (const artwork of ARTWORK) {
  // No dates or producer, so the same artwork always gives the same bytes.
  const doc = await PDFDocument.create({ updateMetadata: false })
  artwork.paint(doc.addPage([...artwork.size]))
  const bytes = await doc.save()
  await writeFile(new URL(artwork.file, OUT), bytes)
  console.log(`${artwork.file} ${bytes.length} bytes`)
}
