# Release notes

One Markdown file per release, named `<version>.md`. The site builds the changelog page and its Atom
feed from these files, and the same file is the body of the GitHub Release.

```md
---
version: 2.1.0 # semver, must match the file name
date: 2027-03-01 # UTC day of the release
platforms: [web, desktop] # one or both
highlights: # optional, a few short lines for the changelog page
  - Faster PDF export
draft: true # optional; drafts show in `pnpm --filter @certinova/site dev` only
---

Notes in plain Markdown. Use ## for sections. Use full https:// links, because the same text is
the GitHub Release body.
```

The site build fails on a file with a bad or missing field, so mistakes don't reach the page.

## Releasing

1. Set the version in `apps/web/package.json` (the app reports it as `__APP_VERSION__`).
2. Write `releases/<version>.md`, or finish the draft: check the date and remove `draft: true`.
3. Merge to `main`, then tag and publish the GitHub Release with the same notes:

   ```bash
   git tag v<version> && git push origin v<version>
   gh release create v<version> --title "CertiNova <version>" --notes "$(pnpm -s release:notes <version>)"
   ```

`pnpm release:notes <version>` prints the notes without the frontmatter. It refuses a draft and
warns when the version differs from `apps/web/package.json`.
