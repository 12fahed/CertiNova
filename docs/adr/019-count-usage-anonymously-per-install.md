# 019. Count generated certificates and app opens anonymously per install

- Status: Accepted
- Date: 2026-12-25

## Context

ADR [010](010-count-batches-anonymously.md) counts one `batch_issued` event per issued batch. The desktop app no longer issues (ADR [018](018-desktop-generates-plain-certificates.md)), and plain certificates on the web are not issued either. We also want to know how many installs are active, not only how many batches exist.

The desktop app has no account and often works offline.

## Decision

The web app and the desktop app send two kinds of anonymous event to the directory Worker:

- `generate`: one per real export run, with the number of certificates. Generating again counts again. Test and sample exports do not count.
- `app_opened`: at most one per install per day.

Each event holds only: event ID, kind, count (for `generate`), format, platform (`web` or `desktop`), operating system family, app version, install ID and time.

- The install ID is random. The app creates it on first run. It is not linked to hardware, an account or a team.
- Events never hold recipient data, names, emails, project titles, design data or account IDs.
- Events wait in a local outbox and go out in batches when the device is online. Failed sends retry later.
- The Worker ignores repeated event IDs, rate-limits per install and per IP, rejects impossible counts and does not store IP addresses.
- D1 keeps raw events for 12 months and daily totals forever.
- The count is always on. There is no setting to turn it off. The first-run notice and the privacy page list every field and why we collect it.

This ADR supersedes ADR 010.

## Consequences

- We can see certificates generated, active installs per day and month, platforms and app versions.
- Events are not signed. Someone can send false events. Limits make this hard at scale, and the data is for analytics only.
- Installs behind firewalls that block the request are not counted. The app must work when sending fails.
- To add a field, we must update the privacy page first.
- Some users object to a count they cannot turn off. The notice must be short, clear and honest.
