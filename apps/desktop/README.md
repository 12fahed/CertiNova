# Desktop app

The CertiNova desktop app (Tauri 2, ADR [009](../../docs/adr/009-tauri-desktop-windows-linux-first.md)).
It is the web app's code with native parts: data in a SQLite file, exports into a folder, and the
fonts installed on the computer. It makes plain certificates only: they carry no signed record and
cannot be verified (ADR [018](../../docs/adr/018-desktop-generates-plain-certificates.md)).

Setup (Rust, WebKitGTK on Linux) is in [CONTRIBUTING](../../CONTRIBUTING.md#desktop-app).

```bash
pnpm desktop dev     # Vite on http://localhost:5176 and the app window, with hot reload
pnpm desktop build   # release build and installers (deb, AppImage; NSIS on Windows)
```

Run `pnpm desktop build --debug --no-bundle` for a quick debug binary without installers.

`pnpm desktop build` makes, in `src-tauri/target/release/bundle/`:

| Installer                            | For                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `CertiNova_<version>_x64-setup.exe`  | Windows 10 and 11, installed for the current user (no admin rights)      |
| `CertiNova_<version>_amd64.AppImage` | Linux; release builds need glibc 2.35 or later (Ubuntu 22.04, Debian 12) |
| `CertiNova_<version>_amd64.deb`      | Debian and Ubuntu: the package `certinova`, needs WebKitGTK 4.1          |

The publisher and package maintainer is "The CertiNova project". Tauri names the Debian package
after the product name (`certi-nova`), so `pnpm desktop build` renames it to `certinova` with
`dpkg-deb` afterwards. The menu entry comes from `src-tauri/linux/certinova.desktop`. Releases
are built on the oldest supported runner (Ubuntu 22.04), whose glibc sets the floor: a build on a
newer system needs a newer glibc (2.38 for a build on Ubuntu 24.04).

## Layout

| Path                          | Contents                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `src/main.ts`                 | Starts the web app (`startApp` in `apps/web/src/bootstrap.ts`) with the parts below |
| `src/platform/`               | Database, save dialogs, folder export and installed fonts over `invoke`             |
| `src/smoke.ts`                | Smoke run for debug builds (see [Smoke run](#smoke-run))                            |
| `src/perf/`                   | The 20,000-row measurement (see [Performance](#performance))                        |
| `src/update-smoke.ts`         | Update test for debug builds (see [Testing an update](#testing-an-update))          |
| `scripts/release-check.ts`    | Checks a release before and after the build                                         |
| `scripts/updater-manifest.ts` | Writes `latest.json` for the updater                                                |
| `scripts/tauri.ts`            | The Tauri CLI; `build` adds the CSP for the built files                             |
| `src-tauri/src/sql/`          | The SQLite connection and its binary request format                                 |
| `src-tauri/src/files.rs`      | Save dialogs, streamed files and folder export                                      |
| `src-tauri/src/fonts.rs`      | Installed fonts, faces cut out of collections                                       |
| `src-tauri/src/updates.rs`    | Update check, download and install                                                  |
| `src-tauri/capabilities`      | The only commands the page may call                                                 |

Vite builds `apps/web/src` with `VITE_PLATFORM=desktop`. The shared code checks
`useCapabilities()`, never the platform. On desktop: no accounts, no support check, no tab lock
(one window, and a second launch focuses it), no row or file size limit on recipient imports, and
usage counts are sent with `platform: 'desktop'`. Environment files are read from this folder
only, never from `apps/web`. Set `VITE_DIRECTORY_URL` here to send usage counts.

## Database

`@certinova/storage/tauri` implements the storage `SqlDriver` over two commands, `sql_open` and
`sql`. Rust keeps one connection to `certinova.sqlite3` in the app data folder (on Linux
`~/.local/share/org.certinova.desktop/`), with WAL, `synchronous=NORMAL` and foreign keys on.

Requests and answers are binary, not JSON: the request is the raw IPC body and the answer an
`ArrayBuffer`, so a 50 MB blob is 50 MB on the wire. The format (little endian) is in
[`packages/storage/src/tauri/wire.ts`](../../packages/storage/src/tauri/wire.ts) and
[`src-tauri/src/sql/wire.rs`](src-tauri/src/sql/wire.rs); both test against the same
[`wire-vectors.json`](../../packages/storage/src/tauri/wire-vectors.json). Integers outside the safe
range come back as `bigint`.

The page sends one request at a time, and the storage driver runs one transaction at a time
(`BEGIN IMMEDIATE`, savepoints inside), the same as on the web. A reloaded page may leave a
transaction open; `sql_open` rolls it back.

## Exports

The Issue screen offers "Files in a folder" (default) or "One ZIP file" for the PDF and PNG
formats. Files in a folder: a native folder dialog, then each certificate is written as its own
file with `create_new`, so a file already there is never replaced. A taken name gets ` (2)`,
` (3)` …, and the result says how many. Cancel deletes the files this export wrote. ZIPs, combined
PDFs and backups go through a native save dialog and are streamed to a `.part` file that is
renamed into place at the end.

## Installed fonts

The font picker lists the fonts on the computer (fontconfig on Linux). Picking one copies the
face's bytes into the workspace like an upload, so projects and backups keep working on other
computers. Faces inside collections (`.ttc`, `.otc`) are cut out into a font file of their own. Fonts
can be up to 40 MB on desktop (`maxFontBytes` in `font-file.ts`), so CJK fonts of about 15 MB fit;
the web keeps 10 MB. A desktop backup with a larger font imports on the web as it is: the font
works there, only new uploads are held to 10 MB. The picker reminds people to check that the
licence allows embedding.

## Security

- Capabilities: the window may call this app's 17 commands and nothing else, not even Tauri's
  core commands or the updater and opener plugins' own commands.
- CSP: `desktopCsp` in `@certinova/headers`, the web app's policy without the hosts that only
  accounts need, plus `ipc:` and `http://ipc.localhost` for the commands. `tauri.conf.json` holds the
  policy without build hashes (a test keeps it equal); `pnpm desktop build` adds the directory
  origin and the hashes of the `<style>` elements libraries insert.
- File names from the page cannot contain path separators or `..`.
- `freezePrototype` is off: pdf-lib assigns `toString` on its prototypes, which throws when
  `Object.prototype` is frozen.

## Smoke run

```bash
VITE_DESKTOP_SMOKE=true pnpm desktop build --debug --no-bundle
CERTINOVA_SMOKE_DIR=/some/empty/folder src-tauri/target/debug/certinova-desktop
```

The first launch times a 50 MB blob through SQL and through the asset store, makes a project with
the first starter and 20 rows, exports 20 PDFs and 3 PNGs into the folder, and imports one installed
font and one face from a collection. Later launches check that the data is still there and export 5
PDFs again, which must be numbered. Each launch writes `smoke-report-<n>.json` into the folder.
`CERTINOVA_SMOKE_DIR` replaces the dialogs in debug builds, and in optimised builds with the Cargo
feature `smoke`, which is never on by default. Release builds always show the dialogs.

## Updates

The app checks for a new version on start, at most once a day, unless Settings › Updates turns
the check off (`updates.autoCheck` in the settings table; Settings also has "Check for updates").
The check asks GitHub for
`https://github.com/12fahed/CertiNova/releases/latest/download/latest.json`; nothing else is sent
and nothing is downloaded until the person presses Install on the notice. The notice shows the
version and the release notes as plain text, then the download progress, then "Restart now". On
Windows the installer runs passively and restarts the app.

- Every update file is signed (minisign). The app checks the signature against the public key in
  `src-tauri/tauri.conf.json` before it writes anything, and `requireSignedVersion` binds the
  signature to the version, so an old signed release cannot be passed off as a new one.
- AppImages and the Windows installer update themselves. A `.deb` copy belongs to the package
  manager: the notice links to the release page instead (the bundle type is written into the
  binary when it is packaged, `tauri::utils::platform::bundle_type`).
- Debug builds read `CERTINOVA_UPDATE_ENDPOINT` instead of GitHub, to test updates locally.
- The check goes through Rust commands (`src-tauri/src/updates.rs`); the page cannot call the
  updater or opener plugins.

**`latest` must be a desktop release.** GitHub's `releases/latest` is the newest published release
that is not a prerelease, whatever its tag. Create web releases with `--latest=false`
([releases/README.md](../../releases/README.md)), and leave "Set as the latest release" ticked when
publishing a desktop release. Otherwise the app finds no `latest.json` and quietly sees no update.

### The signing key

The maintainer makes the key pair once, on their own computer:

```bash
pnpm --filter @certinova/desktop exec tauri signer generate -w ~/.tauri/certinova-updater.key
```

1. Choose a strong password when asked, and keep the private key and the password in a password
   manager. Losing either means installed apps can no longer update: they only accept files signed
   with this key.
2. In the repository settings, add the secrets `TAURI_SIGNING_PRIVATE_KEY` (the content of
   `certinova-updater.key`) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
3. Put the content of `certinova-updater.key.pub` (one line of base64) into
   `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`, replacing the placeholder, and merge it.
   The release workflow fails while the placeholder is there.

Optional: the repository variable `DESKTOP_DIRECTORY_URL` is the directory Worker release builds
send usage counts to (`VITE_DIRECTORY_URL`). Without it they send none.

## Releasing

Desktop versions are independent of the web app's.

1. Set the version in `apps/desktop/package.json` and `src-tauri/Cargo.toml` (both).
2. Write `releases/<version>.md` with `desktop` in `platforms` and without `draft: true`
   ([releases/README.md](../../releases/README.md)).
3. Merge to `main`, then tag: `git tag desktop-v<version> && git push origin desktop-v<version>`.

The tag starts `.github/workflows/desktop-release.yml`:

1. **check**: the tag matches both versions, the updater key is not the placeholder, `smoke` is
   not a default feature, and the release notes exist for desktop (`pnpm release:notes <version>
--platform desktop`).
2. **build** (Windows on `windows-latest`, Linux on `ubuntu-22.04`): `pnpm desktop build`, then
   `release-check.ts built` makes sure no smoke, perf or update-test hook is in the binary or the
   page, then `tauri signer sign --app-version <version>` signs the AppImage and the Windows
   installer with the key from the secrets.
3. **release** (the only job that may write): writes `latest.json` from the signatures
   (`scripts/updater-manifest.ts`) and creates a **draft** GitHub Release with the installers, the
   `.sig` files, `latest.json` and the notes.

Check the draft, then publish it by hand. Installed apps see the update once it is published.

**Windows code signing (SignPath, later).** Sign in the build job, before the updater signature:
the update file must be signed in its final form. Tauri runs `bundle.windows.signCommand` for the
app and the installer; give it to the Windows build with `--config`. Nothing else changes.

## Testing an update

A real update from one local build to another, with a throwaway key (never the release key):

```bash
pnpm --filter @certinova/desktop exec tauri signer generate --ci -p test -w /tmp/u/test.key
PUB=$(cat /tmp/u/test.key.pub)
VITE_DESKTOP_SMOKE=update pnpm desktop build --debug --bundles appimage \
  --config "{\"plugins\":{\"updater\":{\"pubkey\":\"$PUB\"}}}"          # version A
VITE_DESKTOP_SMOKE=update pnpm desktop build --debug --bundles appimage \
  --config "{\"version\":\"2.0.1\",\"plugins\":{\"updater\":{\"pubkey\":\"$PUB\"}}}"  # B
TAURI_SIGNING_PRIVATE_KEY_PASSWORD=test pnpm --filter @certinova/desktop exec tauri signer sign \
  -f /tmp/u/test.key --app-version 2.0.1 <B.AppImage>
```

Serve B, its `.sig` content and a `latest.json` naming them over HTTP, then run A with
`CERTINOVA_UPDATE_ENDPOINT=http://127.0.0.1:<port>/latest.json` and `CERTINOVA_SMOKE_DIR=<folder>`.
The update test build presses Install, restarts into B and writes `update-report-<time>.json`
for each launch.

## Performance

The 20,000-row measurement ([docs/performance.md](../../docs/performance.md#desktop-20000-rows))
runs in an optimised build with the `smoke` feature:

```bash
VITE_DESKTOP_PERF=true VITE_DIRECTORY_URL= pnpm desktop build --features smoke --no-bundle
pnpm --filter @certinova/desktop perf
```

It opens the app on a fresh data folder, imports a CSV of 20,000 rows, scrolls the grid, exports
PDF files and PNG files into a folder, a ZIP of PDFs and one combined PDF, pausing each once, and
cancels a run. `scripts/perf.ts` samples the memory of the app and its WebKit processes, adds the
file and database sizes, opens the app three more times right after killing it, and fails when a
number is over its budget. Rebuild without these settings afterwards.
