# 020. Warn on certificates from keys reported compromised, and retire keys of people who leave

- Status: Proposed
- Date: 2026-12-28

## Context

A signed record (ADR [003](003-signed-record-in-qr-code.md)) carries its issue day `t`. The signer chooses `t`: nothing outside the signer's device stands behind it. The verify page used `t` to decide trust over time:

- A key marked compromised from day `c` makes records with `t ≥ c` untrusted. Records with `t < c` verified.
- A retired key makes records with `t > retiredOn` untrusted. Records on or before that day verified.

Anyone who holds the private key can write any `t`. A thief, or a teammate who left with a device that still holds a key, can date new certificates before the compromise day or the retire day, and they verify. ADR [017](017-verification-needs-an-account.md) says "A stolen key is marked compromised from a date". That rule stops honest dates only. The P12 threat model lists this as finding F2.

Options that we considered:

- **An issuance log in the directory.** Before a batch verifies, the issuer registers its size or a Merkle root of its record hashes. The verifier then trusts only records that were logged before the key was compromised or retired. This closes the gap, but it changes the record format, the Worker API and the issue flow, and it makes issuing depend on the directory being up. Too large for the web launch.
- **A trusted timestamp** from a third party on each batch. Same cost as the log, plus a new dependency.
- **Show the limit to verifiers.** A key that is reported compromised casts doubt on every certificate it signed, whatever its date. The page says so instead of showing green. Keys of people who leave a team are retired automatically, so the window for a departed teammate is short.
- **Do nothing** and document it. Leaves a verified result that is not true.

## Decision

For the web launch we warn, and we retire keys automatically. The issuance log is the full fix for later.

- The verify page never shows a certificate as plain verified when its key is marked compromised. A record dated before `compromisedFrom` gets its own result, `key_reported`, after `revoked` and before `expired` in the verdict order (`apps/verify/src/lib/verdict.ts`). It is amber, says "This signing key was later reported compromised. Certificates it signed can't be fully trusted, even ones dated earlier.", names the compromise day and offers no LinkedIn button. Records dated on or after the day stay untrusted, as before.
- The directory Worker reconciles with Supabase every night (threat model F5). It retires the active keys of deleted teams (`team_deleted`) and the keys whose registering member is no longer in the team (`member_left`), from that day. It never un-retires a key and never changes a compromised one.
- Records dated on or before a key's retire day stay verified. When the directory retired the key itself, the page adds why ("The person who signed it left the issuer's team on …").
- `t` keeps its meaning: the day the issuer says it issued the certificate. The signed record does not change.

## Consequences

- A stolen key can no longer produce a green "verified" once the issuer marks it compromised. Every certificate it ever signed shows the warning, the honest ones too. Issuers should mark a key compromised only when it may really be in the wrong hands, and retire it otherwise.
- A departed teammate's key is retired within about a day of leaving. Until it is retired, and for records they backdate to before the retire day, their certificates still verify. Retiring is not proof against backdating; only the issuance log is.
- A member who is demoted but stays in the team keeps an active key. Owners should retire it on the **Signing** page.
- The public key lookup gains an optional `retiredReason` (`team_deleted`, `member_left` or null). Older clients ignore it.
- ADR 017's sentence about compromised keys is read together with this ADR.
- Later work: an issuance log in the directory, so records verify only when their batch was logged while the key was trusted. It needs a record or API version and its own ADR.
