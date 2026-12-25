# 018. Make the desktop app a local generator without accounts or verification

- Status: Accepted
- Date: 2026-12-25

## Context

ADR [009](009-tauri-desktop-windows-linux-first.md) planned the desktop app with the same features as the web app: signing keys in the OS keychain, verifiable certificates and Cloud Sync.

Verifiable certificates now need an account (ADR [017](017-verification-needs-an-account.md)), and team workspaces are online only (ADR [016](016-online-team-workspaces.md)). The main reasons to use the desktop app are very large batches, export straight to a folder, system fonts and work without the internet.

## Decision

The desktop app is a local certificate generator:

- No sign-in, no team workspaces and no Cloud features.
- No signed records, no verification QR and no verify link. Desktop certificates cannot be verified.
- A design may hold a plain QR code with the user's own text or link.
- All data and files stay on the computer, in native SQLite and normal folders.
- No batch size limit.
- The app counts usage anonymously (ADR [019](019-count-usage-anonymously-per-install.md)).

We ship the desktop app after the web launch. Tauri 2, Windows and Linux first, and SignPath signing stay as in ADR 009.

## Consequences

- No keychain, desktop key registration or desktop sign-in flow.
- The app shows clearly that desktop certificates cannot be verified, and points to the web app for verifiable certificates.
- The shared Vue code hides features by platform through one capabilities setting.
- Users who need verifiable batches larger than the web handles well have no path yet. We review this after launch. The record format does not block desktop signing later.
