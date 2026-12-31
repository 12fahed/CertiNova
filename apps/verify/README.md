# Verify page

The public page that checks a CertiNova certificate (Vue 3, Tailwind 4). Anyone can use it without
an account. It runs at `http://localhost:5174` in development.

## What it does

1. Reads the signed record from the URL fragment (`/#<record>.<signature>`, see
   [`packages/record/SPEC.md`](../../packages/record/SPEC.md) §7). The fragment never leaves the
   browser: requests to the directory carry only the key ID or the design hash.
2. Asks the [directory Worker](../../workers/directory) for the issuer key and the signed
   revocation list, checks the Ed25519 signature and the list (Appendix A), and shows one result:
   verified, not registered, revoked, key reported compromised, expired, invalid, sample, or that
   the check could not be done. The order of the rules is in
   [`src/lib/verdict.ts`](src/lib/verdict.ts). A key marked compromised never gives a plain
   "verified", whatever the record's date ([ADR 020](../../docs/adr/020-warn-on-keys-reported-compromised.md)).
   The page keeps the highest revocation list sequence it accepted per key in `localStorage`
   (at most 200 keys, [`src/lib/revocation-sequences.ts`](src/lib/revocation-sequences.ts)); an
   older list gives "revocation not checked", never "not revoked".
3. After the result shows, redraws the certificate from the issuer's published design, when the
   record has a design hash. The downloaded design must hash to the record's `d`.

Inputs: a link opened directly, a camera scan, an uploaded PDF or image, or a pasted link. PDF and
PNG exports carry the link inside the file. For other pictures the page reads the QR code with the
browser's `BarcodeDetector`, or with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) where the
browser has none. A PDF saved again by another program loses the embedded link; the page then asks
for a scan or a picture.

The first load is the page and the check. These load only when needed:

- the redraw (layout engine, HarfBuzz, the canvas painter, bundled fonts, and pdf.js for PDF
  templates),
- zxing-wasm and its `.wasm` file (served from this site, never a CDN),
- the camera and report dialogs.

## Configuration

Vite reads `apps/verify/.env.local` (see the root [`.env.example`](../../.env.example)).

| Variable             | Meaning                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_DIRECTORY_URL` | The directory Worker, e.g. `http://localhost:8787`. Unset: the page can't check anything and says so.                                                                                                                                      |
| `VITE_DIRECTORY_KEY` | The directory's revocation list key, pinned at build time: the `publicKey` from `GET /v1/directory-key` (base64url). Comma-separate two keys during a rotation. Unset: revocations are not checked, and the page never says "not revoked". |

To get the local key, start the Worker and run:

```bash
curl -s http://localhost:8787/v1/directory-key
```

The Worker must list the verify origin in `ALLOWED_ORIGINS` for reports
(`workers/directory/.dev.vars.example` has `http://localhost:5174`).

## Commands

```bash
pnpm --filter @certinova/verify dev        # http://localhost:5174
pnpm --filter @certinova/verify test
pnpm --filter @certinova/verify build      # dist/, a static site
```

## Security headers

`pnpm build` also writes `dist/_headers` for Cloudflare Pages: a strict Content Security Policy
that allows only this site and `VITE_DIRECTORY_URL`, `Referrer-Policy: no-referrer` so no page
address leaves the browser, and a `Permissions-Policy` that allows only the camera. Set
`VITE_DIRECTORY_URL` in the Pages build environment. Details:
[`docs/security/headers.md`](../../docs/security/headers.md).
