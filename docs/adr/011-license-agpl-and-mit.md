# 011. License apps under AGPL-3.0 and the record library under MIT

- Status: Accepted
- Date: 2026-12-08

## Context

The old versions used the MIT licence. MIT lets anyone run a changed copy as a hosted service and keep the changes closed.

CertiNova is a free product. We want changes to the apps and the server code to stay open, also when someone runs them as a service. The GNU Affero General Public License v3 (AGPL-3.0) requires this: users of a network service can get its source.

The signed record format (ADR [003](003-signed-record-in-qr-code.md)) is different. We want other tools, including closed ones, to read and check our certificates. A strong copyleft licence on the record library would stop some of them.

## Decision

We license the project under AGPL-3.0-only. The full text is in the root `LICENSE` file.
We license `packages/record` under MIT. Its text is in `packages/record/LICENSE`.
Each package states its licence in the `license` field of its `package.json`.

## Consequences

- A hosted fork of CertiNova must publish its source.
- Some companies do not allow AGPL code. They can still use `packages/record` to verify certificates.
- Code that moves from an AGPL package into `packages/record` needs consent from its authors to change the licence. We keep `packages/record` small and self-contained to avoid this.
- Version 2 is new code. The old MIT code stays under the archive tags (ADR [014](014-no-legacy-migration.md)). If we copy old MIT code into version 2, we must keep its copyright notice.
