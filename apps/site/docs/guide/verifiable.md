---
title: Verifiable certificates
description: Issue certificates anyone can check. Sign in, set up a signing key in your browser, verify your domain, publish designs and revoke certificates.
---

# Verifiable certificates

A verifiable certificate has a QR code that holds its details and a digital signature from the issuer. Anyone can scan it and check, in their browser, that the details are genuine and unchanged. If one letter is changed, the check fails.

Verifiable certificates are issued by a **team**. You need:

1. An account. [Sign in](app:/) or create one.
2. A [team workspace](/guide/workspaces#team-workspace), with the role **owner** or **admin**. Editors and viewers can't issue.
3. A signing key on the device you issue from.

A personal project can't issue verifiable certificates. [Copy it to a team](/guide/workspaces#copy-a-personal-project-to-a-team) first.

## How it works

- Your browser makes a signing key. The private part **never leaves this browser**: there is no export and no backup, and the server never signs anything.
- The public part goes to the CertiNova directory, under your team's name. The verify page uses it to check signatures.
- Each certificate gets a signed record with its ID, the issue date, the name and other details. The record goes into the QR code as a verify link. The details sit after the `#` in the link, so the browser never sends them to a server.

The record format is public. See the [record format spec](github:/blob/main/packages/record/SPEC.md) and [ADR 003](github:/blob/main/docs/adr/003-signed-record-in-qr-code.md).

## Set up signing on this device

1. Open the team, then **Signing** in the sidebar.
2. Under **This device**, give the device a name, such as "Chrome on the office laptop", and choose **Set up signing on this device**.

The key works in this browser on this device only. On a new device, or after clearing the browser's data, set up signing again. Certificates you already issued stay valid.

Signing needs a browser with Ed25519 in Web Crypto: a current Chrome, Edge, Firefox or Safari. Setting up needs the internet once; signing after that works offline.

## Team keys

**Team keys** lists every key in the team: the device name, key ID, when it was made, and its status. A team can have up to 20 active keys.

- **Retire** a key you no longer use, such as one on an old laptop. It stops signing new certificates. Certificates it already signed stay valid.
- **Mark compromised** if a key may be in the wrong hands, for example a stolen laptop. Pick the day it was compromised from (UTC). Certificates signed with it on or after that day show as not valid on the verify page. Earlier ones show a warning instead of "verified": whoever has the key could put an earlier date on a new certificate, so the verify page can't tell them apart. You can move the date earlier later, but never later. Mark a key compromised only when it may really be in the wrong hands; otherwise retire it.

CertiNova also retires keys on its own, once a day: every key of a deleted team, and the keys of a member who left the team. Certificates they signed before that day stay valid. If you change someone's role but they stay in the team, retire their keys yourself.

## Verified domains

A verified domain shows beside your team name on the verify page, so people know the certificate comes from, say, `example.edu`. A team can verify up to 10 domains.

1. Under **Verified domains**, enter the domain.
2. Open the DNS settings where the domain is managed.
3. Add a TXT record with the name and value shown, like:

   | Type | Name                     | Value                |
   | ---- | ------------------------ | -------------------- |
   | TXT  | `_certinova.example.edu` | `certinova-verify=…` |

4. Save it, wait a few minutes, then choose **Check now**.

A domain belongs to one team at a time.

## Show the certificate image on the verify page

When you issue, you can turn on **Show the certificate image on the verify page**. The verify page then redraws the certificate from the signed details and the design.

This publishes the design, its images and its fonts to the CertiNova directory, where anyone can download them. Recipient names and photos are not published. You must also tick that you may share the uploaded fonts the design uses. Copies already saved elsewhere may live on even if you remove a published design, so publish only what can stay public.

Published designs are listed under **Published designs** on the Signing page, up to 25 per team. Deleting one hides the image for certificates that use it. They still verify.

## End dates

A certificate can end on a date. Under the signing options, choose **Ends on a date** and pick it. After that day, the verify page shows **Certificate expired**.

## Revoke certificates

If a certificate was issued by mistake or must be withdrawn, revoke it. Revoked certificates show as **Certificate revoked** on the verify page.

1. On the **Issue** step, find the batch under **Issued batches**.
2. Choose **Revoke…** for the whole batch, or **Certificates** to pick some.
3. Pick a reason: issued in error, replaced by a new certificate, withdrawn, the signing key was compromised, fraud, or no reason given.

You can **Undo revoke** later.

## Hiding the recipient's name

When you issue, you can turn on **Hide names in the QR code**. The certificate still shows the name, but its QR code and verify link carry a salted fingerprint of the name instead of the name itself. Someone who opens the link sees **Awarded to a person whose name is hidden**, and can type the name to check it. The check runs in their browser; the typed name is never sent.

- The rest of the certificate's details, such as the project and fields, still show.
- **Download again** gives the same files, with the same hidden names.
- Test exports hide names too, so you can try it first.

## Who your certificates name as the issuer

The verify page shows your team's name and its verified domains. The directory copies the team name from your workspace whenever the team uses its signing features, so a rename shows up there soon after.
