# @certinova/record

Encode, sign, verify and embed the CertiNova signed certificate record. MIT licensed, runs in
browsers and Node, and depends only on `@noble/ed25519` and `@noble/hashes`.

The format is specified in [SPEC.md](SPEC.md). Test vectors are in
[test-vectors/v1.json](test-vectors/v1.json).

## Issue

```ts
import {
  buildVerifyUrl,
  checkUrlSize,
  createRecord,
  createSeedSigner,
  deriveKeyId,
  shortId,
  signRecord,
} from '@certinova/record'

const signer = createSeedSigner(seed) // or any { publicKey, sign(message) } implementation
const record = createRecord({
  keyId: deriveKeyId(signer.publicKey),
  project: 'Introduction to Computing',
  recipientName: 'Ada Lovelace',
  hideName: false, // true: privacy mode, stores a salted name hash
  fields: { grade: 'A' },
  expiresOn: new Date('2028-12-01'),
})
const signed = await signRecord(record, signer)
const url = buildVerifyUrl('https://verify.example', signed)

checkUrlSize(url) // 'ok' | 'warn' (> 700 bytes) | 'block' (> 1200 bytes)
shortId(record.id) // 'NJVX-2GJ3'
```

## Verify

```ts
import { matchesName, verifyRecordUrl } from '@certinova/record'

const result = await verifyRecordUrl(urlOrFragment, async (keyId) => lookUpPublicKey(keyId))
if (result.ok) {
  result.value.project
  matchesName(result.value, typedName)
} else {
  result.code // stable code from ErrorCode, e.g. 'signature_invalid'
}
```

Expected failures return `{ ok: false, code, message }`. Only programming errors throw
(`RecordError` with a `code`, for example when encoding an invalid record).

## Revocation lists

```ts
import { verifyRevocationList } from '@certinova/record'

// envelope: bytes of GET /v1/keys/<keyId>/revocations; directoryKey: the pinned 32-byte key
const list = verifyRevocationList(envelope, directoryKey, { keyId: record.keyId })
if (list.ok && list.value.has(record.id)) {
  // revoked
}
```

The list format is in [SPEC.md, Appendix A](SPEC.md#appendix-a-signed-revocation-lists-version-1).
`signRevocationList(list, signer)` builds a list; the directory Worker uses it.

## Embed in files

```ts
import { embedInPng, extractFromPng } from '@certinova/record/png'
import { extractFromPdf } from '@certinova/record/pdf'

const tagged = embedInPng(pngBytes, url)
extractFromPng(tagged) // { ok: true, value: url }
extractFromPdf(pdfBytes)
```

The PDF writer lives in `@certinova/render` (`savePdfWithRecord`), because it uses `pdf-lib`.

## Other helpers

`parseVerifyUrl`, `decodeRecord`, `encodeRecord`, `verifySignedRecord`, `normaliseName`,
`hashName`, `parseShortId`, `computeDesignHash`, `toEpochDays`, `fromEpochDays`, `encodeCbor`,
`decodeCbor`, `base64UrlEncode`, `base64UrlDecode`.

## Scripts

```sh
pnpm test           # Node
pnpm test:browser   # headless Chromium; run `pnpm exec playwright install chromium` once
pnpm vectors        # regenerate test-vectors/v1.json
```
