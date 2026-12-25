# 003. Put a signed record in the QR code (Ed25519, deterministic CBOR)

- Status: Accepted
- Date: 2026-12-08

## Context

The old verify flow put a UUID in the QR code. The verify page looked up the UUID in the server database. This needs a server for each check, and the certificate is worthless if the server goes down.

We do not store certificates on servers (ADR [002](002-no-server-certificate-storage.md)). Verification must work from the certificate alone.

A QR code has limited space. A readable code at print size holds about 300 to 500 bytes in alphanumeric or byte mode. JSON with a signature is too large and does not have one fixed byte form.

Options that we considered:

- UUID lookup (old model). Small code, but it depends on the server.
- Signed JSON (JWS). Large, and the JSON byte form is not fixed.
- W3C Verifiable Credentials. Too large for a QR code and too complex for this use.
- Deterministic CBOR with an Ed25519 signature. Small, with one fixed byte form, and fast to check in a browser.

## Decision

Each certificate carries a signed record.
We encode the record as deterministic CBOR (RFC 8949, core deterministic encoding).
We sign the bytes with the issuer's Ed25519 key.
We put the record and the signature in the QR code as `https://<verify-domain>/#<record>.<signature>`. Both parts are base64url.
The data is in the URL fragment, so the browser does not send it to the server.
The verify page decodes the record, gets the issuer's public key from the directory (ADR [005](005-use-cloudflare-for-public-data.md)), checks the signature and checks the revocation list.
`packages/record` holds the encoder, the decoder and the signature code. It is MIT licensed (ADR [011](011-license-agpl-and-mit.md)) so that other tools can verify our certificates.

## Consequences

- Anyone can verify a certificate in a browser. The check does not send recipient data to a server.
- The record must stay small. We keep only the fields that prove the certificate: issuer, batch, recipient name, date and a few short fields.
- The record format is a public contract. We must version it and never break old versions.
- If an issuer loses the private key, the issuer cannot issue more certificates with that key. Old certificates stay valid. Key rotation and key revocation need a directory entry.
- A stolen private key can sign false certificates. Revocation of a key must be fast and simple.
- The verify page needs the directory for the public key and the revocation list. If the directory is down, the page cannot complete the check. It must show a clear error, not a false result.
