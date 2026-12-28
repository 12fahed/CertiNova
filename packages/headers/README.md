# @certinova/headers

Generates the Cloudflare Pages `_headers` file for the web app, the verify page and the site:
a strict Content Security Policy built from the app's own build output and environment, plus
HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, CORP and cache rules.

What each app gets and why is in [`docs/security/headers.md`](../../docs/security/headers.md).

```ts
// Vite apps (vite.config.ts): writes dist/_headers after the bundle
import { pagesHeaders } from '@certinova/headers/vite'
plugins: [vue(), pagesHeaders('web')]

// Other builds: call it on the output folder
import { writeHeaders } from '@certinova/headers'
writeHeaders('site', outDir, process.env)
```

| File                  | Holds                                                                        |
| --------------------- | ---------------------------------------------------------------------------- |
| `src/policies.ts`     | The CSP per app, `Permissions-Policy` and the other security headers         |
| `src/csp.ts`          | Serialising, SHA-256 sources, inline script hashes, runtime style hashes     |
| `src/headers-file.ts` | Rendering and parsing `_headers`, with Cloudflare's limits and rule matching |
| `src/build.ts`        | Reading the build output and environment, and writing the file               |
| `src/vite.ts`         | The Vite plugin                                                              |

```bash
pnpm --filter @certinova/headers test
```
