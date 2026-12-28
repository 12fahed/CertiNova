# @certinova/site

The public website: landing page, download page, docs, privacy policy, terms and changelog. It is
one VitePress site with a custom theme, pre-rendered to static HTML. The web app (`apps/web`) and
the verify page (`apps/verify`) are separate sites.

```bash
pnpm --filter @certinova/site dev      # http://localhost:5175, drafts included
pnpm --filter @certinova/site build    # docs/.vitepress/dist
pnpm --filter @certinova/site preview
pnpm --filter @certinova/site test
```

> **Legal review needed before launch.** `docs/privacy.md` and `docs/terms.md` were written to
> match the system as built, but no lawyer has reviewed them. Their shared facts (operator,
> effective date and the `[JURISDICTION]` placeholder) live in `docs/.vitepress/data/legal.ts`.

## Build settings

Set these in the build environment (for example, the Cloudflare Pages project settings). The site
reads them from the process environment only, not from `.env` files.

| Variable                 | Used for                                          | When unset                       |
| ------------------------ | ------------------------------------------------- | -------------------------------- |
| `SITE_URL`               | Canonical URLs, Open Graph, sitemap, robots, feed | `http://localhost:5175`          |
| `APP_URL`                | "Open the app" links                              | `http://localhost:5173`          |
| `VERIFY_URL`             | "Verify a certificate" links                      | `http://localhost:5174`          |
| `DIRECTORY_URL`          | Directory links in docs                           | `http://localhost:8787`          |
| `GITHUB_URL`             | GitHub, Releases, ADR and spec links              | the CertiNova repository         |
| `CF_WEB_ANALYTICS_TOKEN` | Cloudflare Web Analytics beacon                   | no beacon (always none in `dev`) |

The build warns when a URL falls back to a local address. Markdown pages link to these addresses
with aliases that the build expands: `app:/`, `verify:/`, `directory:/…`, `github:/…` and
`releases:`. Internal links are checked at build time, and a dead one fails the build.

## What the build adds

- **Pre-rendered pages** with `cleanUrls`, a sitemap (`sitemap.xml`), `robots.txt` and a 404 page.
- **Meta tags** per page: canonical URL, Open Graph and a large Twitter card. Every page needs a
  `description` in its frontmatter, or the build fails.
- **Open Graph images**, 1200×630 PNG, drawn per page by `lib/og/render.ts` with
  [`@napi-rs/canvas`](https://github.com/Brooooooklyn/canvas) and the self-hosted site fonts. Each
  image is cached in `docs/.vitepress/cache/og/` under a hash of its text and of the renderer and
  fonts, so unchanged pages reuse their PNG and a design change redraws them all. The file name
  carries the hash, so link previews refresh when a page changes.
- **Changelog** at `/changelog` and an Atom feed at `/changelog.xml`, from the release notes in
  [`releases/`](../../releases/README.md). A bad release note fails the build. Drafts show in `dev`
  only.
- **Cloudflare Web Analytics** on every site page, only in builds with `CF_WEB_ANALYTICS_TOKEN`.
  It is cookieless and the privacy policy mentions it.

## Desktop downloads

The download page reads `docs/.vitepress/data/desktop.ts`. When the first desktop release is on
GitHub, set `released: true`: the page shows the download button and drops the "When it's
released" labels from the install notes.

## Content Security Policy (for P12)

The pages need, at least:

- `script-src 'self' https://static.cloudflareinsights.com` plus hashes for VitePress's two inline
  scripts (`check-dark-mode` and `check-mac-os` in every page's `<head>`); hash them from a build.
- `connect-src 'self' https://cloudflareinsights.com` for the analytics beacon.
- `style-src 'self' 'unsafe-inline'`: VitePress sets inline styles.
- `font-src 'self'`, `img-src 'self' data:`.

Without the analytics token, drop the Cloudflare Insights hosts.
