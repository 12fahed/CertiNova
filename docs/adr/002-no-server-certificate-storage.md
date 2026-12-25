# 002. Do not store generated certificates on servers

- Status: Accepted
- Date: 2026-12-08

## Context

The old versions rendered certificates and uploaded the images to Cloudinary, then to Supabase Storage. A batch of 1,000 certificates used hundreds of megabytes. Storage and bandwidth were the largest cost, and they grew with each batch.

Stored files also hold personal data: names, ranks and sometimes email addresses. Each stored file is a privacy risk and a deletion duty.

A certificate does not need a server copy to be verified. The signed record in the QR code (ADR [003](003-signed-record-in-qr-code.md)) proves the content.

## Decision

We draw every certificate on the user's device.
We never upload a generated certificate (PDF or image) to a server that we run.
The user downloads the files or saves them on the device.
The server stores only public data: issuers, public keys, domain checks, revocation lists, usage counts and published design snapshots (ADR [005](005-use-cloudflare-for-public-data.md)).

## Consequences

- Storage cost stays flat as usage grows.
- We do not hold certificate files, so we cannot leak them.
- We cannot email certificates from a server, and we cannot give a hosted download link. The issuer sends the files.
- If the issuer loses the files, the issuer must render them again from the local data or the synced data.
- The verify page cannot show the original file. It shows the signed record and can draw a preview from the published design snapshot.
