// Makes the operator's X25519 key pair for the nightly D1 backups.
//   node scripts/backup-keygen.ts <private key file>
// Writes the private key (PKCS #8 PEM, mode 0600) and prints the public key for the Worker's
// BACKUP_PUBLIC_KEY. Keep the private key off the server, for example in a password manager.

import { existsSync, writeFileSync } from 'node:fs'
import { encodeBase64Url, publicKeyId } from '../src/backup/format.ts'

const file = process.argv[2]
if (!file || file.startsWith('-')) {
  console.error('usage: backup-keygen <private key file>')
  process.exit(2)
}
if (existsSync(file)) {
  console.error(`${file} exists; refusing to overwrite a key`)
  process.exit(1)
}

const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
  'deriveBits',
])) as CryptoKeyPair
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
const base64 = Buffer.from(pkcs8).toString('base64')
const pem = `-----BEGIN PRIVATE KEY-----\n${base64.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`
writeFileSync(file, pem, { mode: 0o600, flag: 'wx' })

const keyId = Buffer.from(await publicKeyId(raw)).toString('hex')
console.error(`private key written to ${file} (key ID ${keyId})`)
console.log(encodeBase64Url(raw))
