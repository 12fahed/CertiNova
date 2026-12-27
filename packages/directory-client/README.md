# @certinova/directory-client

Typed client for the [directory Worker](../../workers/directory), plus the API contract the Worker
itself uses: wire types, stable error codes, limits and the key registration message.

```ts
import { createDirectoryClient, DirectoryError } from '@certinova/directory-client'

const directory = createDirectoryClient({
  baseUrl: import.meta.env.VITE_DIRECTORY_URL,
  getAccessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
})

// Signed in, owner or admin of the team.
const team = directory.team(teamId)
const key = await team.keys.register(signer, 'Office laptop') // any { publicKey, sign } Signer
await team.revocations.revoke(key.keyId, [record.id], 'issued_in_error') // batches of 5,000
const design = await team.designs.publish(snapshotBytes, { fontLicence: true }) // design.hash = `d`
await team.domains.add('example.edu') // then publish design.record as TXT and call check()

// Public, no account.
// lookupKey and revocationList revalidate with the server (cache: 'no-cache').
const info = await directory.lookupKey(keyIdHex) // null when unknown
const list = await directory.revocationList(keyIdHex) // verify with verifyRevocationList
const bytes = await directory.design(hashHex)

try {
  await team.keys.retire(key.keyId)
} catch (error) {
  if (error instanceof DirectoryError) error.code // e.g. 'forbidden', 'rate_limited'
}
```

Failed calls throw `DirectoryError` with the HTTP `status`, the stable `code` from `ErrorCode`
(or `network_error`, `http_error`) and `retryAfter` in seconds on 429.
