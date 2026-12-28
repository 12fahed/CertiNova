---
title: For developers
description: The signed record format, architecture decisions, the code layout and how to contribute to CertiNova.
---

# For developers

CertiNova is open source. The code, the decisions behind it and the record format are all on [GitHub](github:/).

## Record format

Each verifiable certificate holds a signed record: deterministic CBOR signed with Ed25519, base64url-encoded in the fragment of the verify link. The format is frozen and versioned so any tool can check CertiNova certificates.

- [Record format spec](github:/blob/main/packages/record/SPEC.md), including the signed revocation lists.
- `packages/record` is MIT licensed, so other tools can verify CertiNova certificates.

## Architecture decisions

Each important decision has an architecture decision record (ADR): the context, the decision and what follows from it.

- [All ADRs](github:/tree/main/docs/adr)
- [001: Build local-first with SQLite on the device](github:/blob/main/docs/adr/001-build-local-first.md)
- [002: Do not store generated certificates on servers](github:/blob/main/docs/adr/002-no-server-certificate-storage.md)
- [003: Put a signed record in the QR code](github:/blob/main/docs/adr/003-signed-record-in-qr-code.md)
- [016: Team workspaces online, personal workspaces on the device](github:/blob/main/docs/adr/016-online-team-workspaces.md)
- [017: Require an account to issue verifiable certificates](github:/blob/main/docs/adr/017-verification-needs-an-account.md)
- [018: The desktop app makes plain certificates](github:/blob/main/docs/adr/018-desktop-generates-plain-certificates.md)
- [019: Count usage anonymously per install](github:/blob/main/docs/adr/019-count-usage-anonymously-per-install.md)

## Contributing

- Read [CONTRIBUTING.md](github:/blob/main/CONTRIBUTING.md) to set up the repository and open a pull request.
- Report bugs and suggest features in [GitHub issues](github:/issues).
- Report security problems privately, as in [SECURITY.md](github:/blob/main/SECURITY.md).
- The project follows a [code of conduct](github:/blob/main/CODE_OF_CONDUCT.md).

## Licence

The apps are under [AGPL-3.0](github:/blob/main/LICENSE). The record library is under MIT. The bundled fonts keep their own SIL Open Font License.
