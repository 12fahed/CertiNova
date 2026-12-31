---
title: Verifying a certificate
description: Check a CertiNova certificate on the verify page and learn what each result means. Add it to LinkedIn or report an issuer.
---

# Verifying a certificate

Anyone can check a verifiable CertiNova certificate, with no account. Open the [verify page](verify:/) and:

- **Scan QR with camera**: point your camera at the code on the certificate. The picture stays on your device.
- **Upload PDF or image**: the certificate file, or a photo of its QR code, up to 50 MB. It's read on your device.
- **Paste a verify link**: the whole link, starting with `https://` and with a `#` in it.

Scanning the QR code with a phone camera opens the verify page too.

## What is sent, and what isn't

The check runs in your browser. The certificate's details are in the link after the `#`, and the browser never sends that part to a server. The verify page asks the CertiNova directory only for the issuer's public key, its revocation list and, if published, the certificate's design. None of these requests holds the certificate's details.

## What the results mean

| Result                                       | What it means                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Certificate verified**                     | The signature is valid and the certificate has not been revoked.                                                                                                                |
| **Signature valid, revocation not checked**  | The issuer signed these details and they're unchanged, but the revocation list couldn't be checked, or was older than one your browser already saw. Ask the issuer if in doubt. |
| **Certificate expired**                      | The signature is valid, but the certificate's end date has passed.                                                                                                              |
| **Certificate revoked**                      | The signature is genuine, but the issuer withdrew the certificate. It's no longer valid.                                                                                        |
| **Signing key reported compromised**         | The issuer later reported the key compromised. The certificate is dated earlier, but whoever held the key could pick any date, so it can't be fully trusted. Ask the issuer.    |
| **Signing key compromised**                  | The issuer reported that the key was compromised from a date. Certificates it signed on or after that day can't be trusted.                                                     |
| **Signed after the key was retired**         | The issuer stopped using this key before the certificate's issue date. It can't be trusted.                                                                                     |
| **Issuer not registered, cannot be checked** | The key isn't in the CertiNova directory, so nobody can confirm who issued it. Don't treat it as valid.                                                                         |
| **This is a sample, not a real certificate** | It was made to test a design. It proves nothing.                                                                                                                                |
| **Certificate not valid**                    | The signature doesn't match. The details were changed, or someone else signed them. Don't trust it.                                                                             |
| **Certificate details can't be read**        | The link doesn't hold a valid CertiNova certificate. It may be damaged, or made by another tool.                                                                                |
| **This link is broken**                      | Part of the link is missing or changed. Copy the whole link again, or scan the QR code.                                                                                         |
| **Can't check right now**                    | You seem to be offline, or the directory can't be reached. This doesn't mean the certificate is invalid. Choose **Try again**.                                                  |
| **Too many checks**                          | Too many checks came from your network. Wait a minute and try again.                                                                                                            |

A verified result shows who the certificate was awarded to, the issuer's team name, and any domain the issuer proved it controls. If the issuer published the design, the page also redraws the certificate. Recipient photos are never published, so the redrawn picture shows an outline instead.

If the issuer hid the name, you can type it to check it. The name is checked on your device and never sent.

### Dates and keys

The issue date is written by whoever signs the certificate. That is why a key reported compromised casts doubt on every certificate it signed, even ones dated before the problem. When a key was retired because its team was deleted or the person who set it up left the team, a verified result says so; certificates signed before then still count.

To catch an older revocation list being sent again, the page remembers in your browser the newest list it has seen for each issuer key (up to 200 keys). It never stores the certificate's details.

## Plain certificates

Certificates made without an account, and every certificate from the desktop app, are plain. They have no verify link and can't be checked here. A QR code on them holds the issuer's own text or link.

## Add to LinkedIn

On a verified certificate, **Add to LinkedIn** opens LinkedIn's "add certification" form, filled in with the certificate's title, the issuer's name, the dates, the short ID and the verify link. The verify link includes the certificate's details, so they go to LinkedIn when you use this button. **Copy link** copies the verify link instead.

## Report an issuer

If an issuer seems fake or misused, choose **Report this issuer** on the result. Pick what's wrong and add details if you like (up to 1,000 characters; don't include personal details). The report doesn't include the certificate's details or any contact details. We review every report.
