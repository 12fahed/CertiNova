---
title: FAQ
description: Short answers about cost, accounts, privacy, verification, batch sizes and the desktop app.
---

# FAQ

## Is CertiNova free?

Yes. There are no paid plans. The code is open source under the AGPL-3.0 licence, and the record library is MIT.

## Do I need an account?

Not for plain certificates. You need an account for team workspaces and for verifiable certificates.

## Do you store my certificates?

No. Certificates are drawn on your device and you download them. We never receive the files. If you lose them, download the batch again from the **Issue** step.

## Who can see my recipient list?

In a personal workspace, only you, on your device. In a team workspace, the members of that team. Recipient names and photos are never published to the verify page.

## Why can't my certificates be verified?

Only verifiable certificates can be checked. They need an account, a team where you're an owner or admin, and a signing key on your device. Certificates from a personal workspace, and from the desktop app, are plain. See [Verifiable certificates](/guide/verifiable).

## I lost my laptop. Are my certificates still valid?

Yes. Certificates you already issued stay valid. Sign in on another device and set up signing again. If the laptop may be in the wrong hands, mark its key **compromised** from the day you lost it on the **Signing** page. See [Team keys](/guide/verifiable#team-keys).

## Can I move my work to another browser?

For a personal workspace, export a backup on the **Your data** page and import it in the other browser. Team workspaces are online, so just sign in.

## How big can a batch be?

The web app is best up to about 2,000 rows a batch, and a list can hold up to 50,000 rows. The desktop app, when it's out, has no limit.

## When is the desktop app coming?

After the web launch. See [Download](/download) and watch [GitHub Releases](releases:).

## Does CertiNova work offline?

The web app needs the internet to load. Your personal workspace's data stays on your device and doesn't depend on our servers. Team workspaces are read-only offline. The desktop app, when it's out, works fully offline.

## Can I turn off the usage count?

No. CertiNova counts generated certificates and app opens anonymously, and it can't be turned off. It never includes recipient data, names or account details. See [What CertiNova counts](/privacy/usage).

## Is CertiNova in other languages?

The app, site and verify page are in English only. Your certificates can be in any language and script, including Hindi and Marathi.

## How do I report a bug or ask for a feature?

Open an issue on [GitHub](github:/issues). For security problems, see [our security policy](github:/blob/main/SECURITY.md).

For a bug, add a diagnostic report: in the app, go to **Settings**, then **Help**, and choose **Copy diagnostic report…** (screens that show an error offer it too). The app shows the whole report first, then copies it so you can paste it into the issue. It holds the app version, your browser and operating system, which browser features work, storage use, whether you're signed in, how many projects, designs, lists and batches your device holds, and the last 20 errors. Names, emails, links and IDs are removed from the errors, and it never includes your recipients, titles or any IDs.
