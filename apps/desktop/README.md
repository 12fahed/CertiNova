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

## Layout

| Path                     | Contents                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `src/main.ts`            | Starts the web app (`startApp` in `apps/web/src/bootstrap.ts`) with the parts below |
| `src/platform/`          | Database, save dialogs, folder export and installed fonts over `invoke`             |
| `src/smoke.ts`           | Smoke run for debug builds (see [Smoke run](#smoke-run))                            |
| `scripts/tauri.ts`       | The Tauri CLI; `build` adds the CSP for the built files                             |
| `src-tauri/src/sql/`     | The SQLite connection and its binary request format                                 |
| `src-tauri/src/files.rs` | Save dialogs, streamed files and folder export                                      |
| `src-tauri/src/fonts.rs` | Installed fonts, faces cut out of collections                                       |
| `src-tauri/capabilities` | The only commands the page may call                                                 |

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
computers. Faces inside collections (`.ttc`, `.otc`) are cut out into a font file of their own. The
upload limit (10 MB) applies. The picker reminds people to check that the licence allows embedding.

## Security

- Capabilities: the window may call this app's 13 commands and nothing else, not even Tauri's
  core commands.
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
`CERTINOVA_SMOKE_DIR` replaces the dialogs in debug builds only.
