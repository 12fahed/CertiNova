# 017. Require an account to issue verifiable certificates

- Status: Accepted. Compromised keys amended by [020](020-warn-on-keys-reported-compromised.md)
- Date: 2026-12-25

## Context

A signed record (ADR [003](003-signed-record-in-qr-code.md)) carries only the 8-byte key ID of the issuer, not the public key. A verifier can check the signature only when the key is in the directory. A certificate from an unregistered key shows "issuer not registered, cannot be checked".

The first plan let anyone register a key without an account, protected by Turnstile and a proof of key ownership. This adds a registration flow, a lost-key flow and spam controls for anonymous issuers. The issuer identity that a verifier sees is also weak, because nobody stands behind it.

Accounts now exist for team workspaces (ADR [016](016-online-team-workspaces.md)).

## Decision

Only signed-in users issue verifiable certificates.

- Without an account, the web app makes plain certificates. They have no signed record and no verification QR.
- A signed-in Owner or Admin creates a signing key on the device. The app registers the public key with the directory Worker. The Worker accepts the request only with a valid Supabase access token and checks the user's role in the team.
- The issuer in the directory is the team. Keys, revocations and published designs belong to the team.
- A lost key is replaced by signing in on a new device and registering a new key. A stolen key is marked compromised from a date.
- The private key never leaves the device. The server never signs.
- Any design may hold a plain QR code with the user's own text or link. It is not a verification QR.

## Consequences

- No anonymous registration, Turnstile check or proof-of-ownership flow in the directory. Turnstile stays only on account sign-up.
- The verifier sees a real issuer: a team with an account, and optionally a checked domain.
- Revocation, key rotation and "report this issuer" work through the account.
- Issuing verifiable certificates needs the internet once, to register the key. Signing after that works offline.
- The Worker must verify Supabase access tokens (JWKS) and read team roles. It must not read other private data.
- Marking a key compromised from a date does not stop backdating: the signer picks the record's date. ADR [020](020-warn-on-keys-reported-compromised.md) records the limit and how the verify page and the directory handle it.
