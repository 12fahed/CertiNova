# Web app

The main CertiNova app: design editor, recipients and batches (Vue 3, Tailwind 4, PWA). It runs at
`http://localhost:5173` in development. Build settings are the `VITE_` variables in the root
[`.env.example`](../../.env.example).

```bash
pnpm --filter @certinova/web dev        # http://localhost:5173
pnpm --filter @certinova/web test
pnpm --filter @certinova/web build      # dist/, a static site
```

## Security headers

`pnpm build` also writes `dist/_headers` for Cloudflare Pages: a strict Content Security Policy
and the other security headers. The CSP allows only the origins the build is configured for:
Supabase (when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set), Turnstile (when
`VITE_TURNSTILE_SITE_KEY` is also set), the directory (`VITE_DIRECTORY_URL`) and Google Sheets.
Set these in the Pages build environment, not only in `.env.local`, or the deployed CSP will block
them. Details: [`docs/security/headers.md`](../../docs/security/headers.md).
