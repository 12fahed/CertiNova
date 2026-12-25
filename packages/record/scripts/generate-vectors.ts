// Writes test-vectors/v1.json. Run with `pnpm --filter @certinova/record vectors`.
import { writeFileSync } from 'node:fs'
import { generateVectors } from './vectors.ts'

const target = new URL('../test-vectors/v1.json', import.meta.url)
writeFileSync(target, `${JSON.stringify(await generateVectors(), null, 2)}\n`)
console.log(`wrote ${target.pathname}`)
