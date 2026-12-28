---
title: Browser support
description: The browsers CertiNova works in, the features it needs, and what to do when it can't start.
---

# Browser support

CertiNova keeps your work in your browser, so it needs a recent one. It works in:

- **Chrome**, last 2 versions
- **Edge**, last 2 versions
- **Firefox**, last 2 versions
- **Safari 17** or newer

Chrome and Edge are best for big batches: they save the file straight to disk as it's made. Other browsers build it in memory first.

## What CertiNova needs

- A secure page (`https://`).
- Storage for websites, including the browser's private file storage (OPFS) and IndexedDB.
- Web workers and Web Locks.
- Built-in compression (CompressionStream).

Verifiable certificates also need Ed25519 in Web Crypto, which current versions of these browsers have.

## If CertiNova can't start

CertiNova shows a message that says what's wrong:

- **Update your browser**: the browser is too old. Update it, or use one from the list above.
- **Storage is blocked**: often a private or incognito window. Open CertiNova in a normal window.
- **Storage is turned off**: the browser's settings block site storage. Allow it for CertiNova.
- **Your device storage is full**: free some space, then reload.
- **Open CertiNova over HTTPS**: the page was opened without a secure connection.
- **Reload to get the latest CertiNova**: your workspace was saved by a newer version. Reload the page.

## Phones and tablets

CertiNova runs on phones and tablets in the browsers above. The design studio needs a screen at least 768 pixels wide; on smaller screens it shows a preview only.

## One tab at a time

Your projects can be open in one tab at a time. If CertiNova is open in another tab, the new tab offers **Use here**, and the other tab stops.

## The verify page

The verify page works in any current browser and needs no storage. Scanning with the camera needs camera permission.
