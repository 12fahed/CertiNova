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

The web and desktop apps have their own versions, but a version number is used once: one file per
version. A release of both apps at the same version lists both platforms; otherwise pick the next
free number for the app you release.

## Releasing

Desktop releases are tagged `desktop-v<version>` and built by CI; see
[apps/desktop/README.md](../apps/desktop/README.md#releasing). For the web app:

1. Set the version in `apps/web/package.json` (the app reports it as `__APP_VERSION__`).
2. Write `releases/<version>.md`, or finish the draft: check the date and remove `draft: true`.
3. Merge to `main`, then tag and publish the GitHub Release with the same notes:

   ```bash
   git tag v<version> && git push origin v<version>
   gh release create v<version> --title "CertiNova <version>" --latest=false \
     --notes "$(pnpm -s release:notes <version>)"
   ```

   `--latest=false`: the desktop app looks for updates in the release GitHub marks as latest, so
   that must stay a desktop release.

`pnpm release:notes <version>` prints the notes without the frontmatter. It refuses a draft and
notes that do not list the platform, and warns when the version differs from
`apps/web/package.json`. With `--platform desktop` it checks `apps/desktop/package.json` instead
and fails on a difference.
