# 001. Build local-first with SQLite on the device

- Status: Accepted. Team workspaces amended by [016](016-online-team-workspaces.md)
- Date: 2026-12-08

## Context

CertiNova is free. We cannot pay for servers that grow with each user.
The old versions kept all data on a server (MongoDB, then Postgres with Hasura). Each user added cost to the database, the API host and file storage.

Most users are one person or a small team. They issue a batch, download it and leave. They do not need a server to do this work.

Browsers now give a persistent, fast file system to each origin: the Origin Private File System (OPFS). SQLite compiled to WebAssembly runs on OPFS with good speed. The same SQL runs on native SQLite in a desktop app.

Options that we considered:

- Server database with a thin client (the old model). Simple sync, but the cost grows with users and the app does not work offline.
- IndexedDB with a document wrapper. No SQL, weak queries, and a different model from the desktop app.
- SQLite on the device. One schema and one query layer for the browser and the desktop.

## Decision

We store all user data in SQLite on the device.
In the browser, we use SQLite WASM on OPFS in a worker.
On the desktop, we use native SQLite.
`packages/storage` holds the schema, the migrations and the data access code for both targets.
The server is optional. Cloud Sync (ADR [006](006-use-supabase-with-own-sync.md)) copies data to a server only when the user turns it on.

## Consequences

- The app works offline after the first load. It installs as a PWA.
- Server cost does not grow with the number of local users.
- The user owns the data. If the user clears site data or loses the device, the data is gone. We must show this clearly and offer export and encrypted backup.
- OPFS needs a recent browser. Some private browsing modes block it. We must detect this and show a clear message.
- Only one tab can hold the OPFS database lock at a time. We must coordinate tabs.
- Schema migrations run on each device. We must test migrations from every released version.
