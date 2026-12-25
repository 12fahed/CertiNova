# 009. Ship a Tauri desktop app, Windows and Linux first

- Status: Accepted. Scope amended by [018](018-desktop-generates-plain-certificates.md)
- Date: 2026-12-08

## Context

Some users work in places with weak or no internet, or on locked-down computers where browser storage is cleared. A desktop app keeps data in a normal file and runs fully offline.

Options that we considered:

- Electron. Mature, but each app ships Chromium, so the installer is large (over 80 MB).
- Tauri 2. Uses the system webview, so the installer is small. The backend is Rust. Native SQLite is simple to add.
- PWA only. No install step, but storage can be cleared and file access is limited.

Code signing matters. Unsigned apps show strong warnings on Windows and macOS.

- macOS signing and notarization need an Apple Developer account at $99 per year.
- Windows signing is free for open-source projects through the SignPath Foundation.
- Linux packages do not need a paid certificate.

## Decision

We ship a desktop app with Tauri 2 in `apps/desktop`.
It reuses the web app code and uses native SQLite (ADR [001](001-build-local-first.md)).
We release for Windows and Linux first.
We sign Windows builds through the SignPath Foundation.
We add macOS when the project can pay for an Apple Developer account.

## Consequences

- Small installers and low memory use.
- The system webview differs per platform (WebView2 on Windows, WebKitGTK on Linux). We must test the editor and the render workers on each.
- macOS users must use the PWA until we add a macOS build.
- SignPath has its own rules and review. Release builds must run in CI that SignPath accepts.
- Contributors who work on the desktop shell need a Rust toolchain.
