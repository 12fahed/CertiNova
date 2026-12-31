---
title: Accessibility
description: How accessible CertiNova's web app, verify page and website are, what we know still falls short, and how to tell us about a problem.
sidebar: false
prev: false
next: false
editLink: false
---

# Accessibility

CertiNova should work for everyone who makes or checks a certificate, whether they use a keyboard, a screen reader, magnification or a phone.

## Our target

We aim to meet the [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/) at level AA in the web app, the verify page and this website.

## Where we are

CertiNova **partially conforms** to WCAG 2.2 AA: most of it meets the guidelines, and the known gaps are listed below.

Before the 2.0 release we checked every screen with automated tests and by hand, in Chrome and Firefox, at desktop and phone sizes, in light and dark mode: keyboard use, focus, names of controls, contrast, zoom and text spacing. What we found was fixed. The full audit, criterion by criterion, is in the [accessibility audit](github:/blob/main/docs/accessibility.md).

## Known gaps

- **Certificates are images, not accessible documents.** The PDFs and PNG images CertiNova makes have no tags or text alternative. The verify page shows every detail as text, so anyone can check a certificate with a screen reader.
- **Editing a design needs a wide screen.** On a phone, or at very high zoom, the design studio shows a preview only. Everything else works at any size.
- **Screen readers.** We haven't yet tested with screen readers such as NVDA or VoiceOver ourselves. The controls are named and the keyboard works throughout, but there may be rough edges.
- **Other companies' widgets.** The human check (Cloudflare Turnstile) and Google sign-in are not ours.

## Tell us about a problem

If something in CertiNova is hard to use, or you can't use it at all, open an [issue on GitHub](github:/issues). Say what you tried to do, where, and what you use (browser, screen reader or other tools). We treat accessibility problems as bugs.

Last reviewed for the 2.0 release.
