---
title: What CertiNova counts
description: CertiNova counts generated certificates and app opens anonymously. Every field, why we collect it, and how long we keep it.
---

# What CertiNova counts

CertiNova counts two things, anonymously: how many certificates are generated, and how many installs are in use. It does this so we know whether the project is useful, which platforms and formats to look after, and which versions are still running. The decision is in [ADR 019](https://github.com/12fahed/CertiNova/blob/main/docs/adr/019-count-usage-anonymously-per-install.md).

Counting is always on. There is no setting to turn it off. The first time you open CertiNova, a short notice says so and links here. Nothing is sent before that notice has been shown.

## When an event is sent

- **Generate**: once each time you export certificates for real (a plain or a verifiable batch). Test exports of a few rows do not count. Exporting the same batch again counts again.
- **App opened**: at most once per install per day. A day is a UTC calendar day.

Events wait in a small outbox on your device and go out in batches when you are online, so CertiNova never waits for the network. If sending fails, the app tries again later. The outbox holds at most 1,000 events and drops events older than 30 days.

## Every field

An event holds these fields and nothing else.

| Field       | Example                                | Why we collect it                                                                                                                                |
| ----------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`        | `0193f2a1-7c4e-7b2a-9d10-3f6c2e8a5b71` | A random ID for the event, so an event sent twice is counted once.                                                                               |
| `kind`      | `generate`                             | Whether certificates were generated (`generate`) or the app was opened (`app_opened`).                                                           |
| `count`     | `120`                                  | How many certificates the export made. `generate` only.                                                                                          |
| `format`    | `pdf-zip`                              | `pdf-zip`, `pdf-combined` or `png-zip`: which export formats people use. `generate` only.                                                        |
| `platform`  | `web`                                  | `web` or `desktop`.                                                                                                                              |
| `os`        | `windows`                              | The operating system family: `windows`, `macos`, `linux`, `android`, `ios`, `chromeos` or `other`. Never the version, the browser or the device. |
| `version`   | `2.0.0`                                | The CertiNova version, so we know which releases are still in use.                                                                               |
| `installId` | `5b0e8c1f-2d7a-4e39-a6b4-91c3f0d2e7a8` | A random ID made the first time CertiNova opens on this device or browser. It counts installs, not people.                                       |
| `time`      | `1798372800000`                        | When it happened (Unix milliseconds).                                                                                                            |

An example `generate` event:

```json
{
  "id": "0193f2a1-7c4e-7b2a-9d10-3f6c2e8a5b71",
  "kind": "generate",
  "count": 120,
  "format": "pdf-zip",
  "platform": "web",
  "os": "windows",
  "version": "2.0.0",
  "installId": "5b0e8c1f-2d7a-4e39-a6b4-91c3f0d2e7a8",
  "time": 1798372800000
}
```

## What is never sent

- Recipient data: names, emails, photos or any other column of your lists.
- Project titles, design names, designs, fonts or images.
- Account IDs, team IDs or email addresses. The install ID is not linked to your account, your team or your hardware.
- The browser's user agent string or the exact operating system version.

The install ID lives in the app's database on your device. Workspace backups (`.certinova` files) leave it out, and restoring a backup never replaces it, so a restored copy counts as its own install.

## On the server

Events go to the CertiNova directory Worker on Cloudflare. Like any web request, it reaches the server with your IP address and your browser's usual headers. The Worker uses a hash of the IP, with a salt that changes every day, only to limit how many requests one address can send. It does not store IP addresses or their hashes, and it does not store the request headers.

- Raw events are kept for 12 months, then deleted.
- Daily totals (per day, kind, platform, OS family, version and format: events, certificates and distinct installs) and monthly active installs are kept for good.
- Only the CertiNova maintainers can see the totals.

## Blocking it

You can block the requests with a firewall, a content blocker or a DNS filter: block `POST` requests to the directory Worker's `/v1/events` address. CertiNova works the same when sending fails. Events then stay in the outbox until they are 30 days old, and are deleted from your device after that.

If we ever add a field, we update this page first.

The rest of what CertiNova does with data is in the [privacy policy](/privacy).
