// Decrypts a nightly D1 backup into SQL for `wrangler d1 execute --file`.
//   node scripts/backup-restore.ts <backup.cnbak> --key <private key file> [--out <file.sql>]
// Without --out the SQL goes to stdout. Nothing is written unless the whole file checks out.

import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { BackupFormatError, decryptBackup } from '../src/backup/format.ts'

function fail(message: string, code = 1): never {
  console.error(`backup-restore: ${message}`)
  process.exit(code)
}

let args: ReturnType<typeof parse>
function parse() {
  return parseArgs({
    allowPositionals: true,
    options: { key: { type: 'string' }, out: { type: 'string' } },
  })
}
try {
  args = parse()
} catch (error) {
  fail((error as Error).message, 2)
}
const [input] = args.positionals
const keyFile = args.values.key
if (!input || !keyFile || args.positionals.length !== 1) {
  fail('usage: backup-restore <backup.cnbak> --key <private key file> [--out <file.sql>]', 2)
}

const pem = readFileSync(keyFile, 'utf8')
const body = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem)?.[1]
if (!body) fail(`${keyFile} is not a PKCS #8 PEM private key`)
let privateKey: CryptoKey
let publicKey: Uint8Array
try {
  const der = Buffer.from(body.replace(/\s+/g, ''), 'base64')
  const extractable = await crypto.subtle.importKey('pkcs8', der, { name: 'X25519' }, true, [
    'deriveBits',
  ])
  const jwk = await crypto.subtle.exportKey('jwk', extractable)
  publicKey = new Uint8Array(Buffer.from(jwk.x!, 'base64url'))
  privateKey = await crypto.subtle.importKey('pkcs8', der, { name: 'X25519' }, false, [
    'deriveBits',
  ])
} catch {
  fail(`${keyFile} is not an X25519 private key`)
}

try {
  const { header, plaintext } = await decryptBackup(new Uint8Array(readFileSync(input)), {
    privateKey,
    publicKey,
  })
  console.error(
    `backup-restore: ${header.database}, made ${new Date(header.created).toISOString()}, ` +
      `${plaintext.length} bytes of SQL`,
  )
  if (args.values.out) {
    const temporary = `${args.values.out}.partial`
    writeFileSync(temporary, plaintext, { mode: 0o600 })
    renameSync(temporary, args.values.out)
  } else {
    process.stdout.write(plaintext)
  }
} catch (error) {
  if (error instanceof BackupFormatError) fail(`${input}: ${error.message}`)
  throw error
}
