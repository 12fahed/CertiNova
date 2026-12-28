# Supabase

Team workspaces live here (ADR [016](../docs/adr/016-online-team-workspaces.md)). Personal workspaces stay in SQLite on the device and never reach this database.

## Layout

- `config.jsonc`: the local stack and the auth settings.
- `migrations/`: the schema. Apply them with `pnpm db:reset`.
- `tests/`: pgTAP tests. `_helpers.psql` holds the shared fixture and helpers.
- `templates/`: auth email templates.

## Schema

Every team table has a `team_id`. Composite foreign keys keep a child in its parent's team. IDs are UUIDv7 and the client makes them, as on the device. The server sets `created_at` and `updated_at`, and `team_id` never changes.

| Table              | What it holds                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`         | One per account: email, display name, avatar.                                                                                     |
| `teams`            | A team workspace.                                                                                                                 |
| `team_members`     | Who is in a team, with a role.                                                                                                    |
| `team_invites`     | Invite links. The token hash is in `private.invite_tokens`, out of the API.                                                       |
| `team_usage`       | Stored bytes and recipient rows per team. Kept by triggers. Bytes count the objects in Storage, see [Files](#files).              |
| `folders`          | Folder tree.                                                                                                                      |
| `projects`         | Projects, optionally in a folder.                                                                                                 |
| `designs`          | Design documents (JSON).                                                                                                          |
| `design_versions`  | Saved versions. The server numbers them. Only the label changes.                                                                  |
| `design_locks`     | Soft locks on designs. Written through RPCs only.                                                                                 |
| `team_files`       | One row per stored file, keyed by SHA-256. The object is `<team_id>/<sha256>`.                                                    |
| `assets`           | Templates, images and fonts. Point at a `team_files` row.                                                                         |
| `recipient_lists`  | Lists with columns, field map and source. `row_count` and `photo_count` are kept by triggers.                                     |
| `recipient_rows`   | List rows.                                                                                                                        |
| `recipient_photos` | Photos for a list, by file key. Point at a `team_files` row.                                                                      |
| `batches`          | Issued batches. Only `status` and `purged_at` change. `key_id` is the directory key ID (16 hex characters) of verifiable batches. |
| `batch_rows`       | Rows of a batch. Added only while the batch is `draft` or `issuing`.                                                              |
| `batch_photos`     | Photos a batch keeps, so it can be drawn again. Point at a `team_files` row.                                                      |
| `settings`         | Team settings, by key.                                                                                                            |

Helper functions live in the `private` schema, which the API does not expose. So do two tables the API never reaches: `private.deleted_teams` (the ID of every deleted team) and `private.directory_reconcile_tokens` (see [Directory reconcile](#directory-reconcile)).

### Team IDs are never reused

The app makes team IDs, and the directory keeps a team's keys, verified domains and published designs under that ID. A trigger records the ID of every deleted team in `private.deleted_teams`, and creating a team with such an ID fails with `CN045`, whoever inserts it. Without this, anyone could create a team with a deleted team's public ID and inherit its directory entry (threat model F1).

## Roles

| Role   | Can                                                                                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer | Read everything in the team.                                                                                                                                                    |
| Editor | Also write folders, projects, designs, versions, files, assets, lists, rows, photos and settings. Lock designs.                                                                 |
| Admin  | Also issue: write batches, batch rows and batch photos. Rename the team. Invite editors and viewers, revoke invites, change and remove editors and viewers. Break design locks. |
| Owner  | Also delete the team, invite admins, change and remove admins and owners, and transfer ownership.                                                                               |

- A team always keeps an owner. Nobody can demote or remove the last owner, and the last owner cannot leave.
- Any member can leave.
- An account deletes itself with `delete_my_account()`. It is refused (`CN044`) while the account is the only owner of a team with other members. Teams where it is the only member are deleted with it, and pending invites it made are revoked.
- When the account of the last owner is deleted some other way (by the service role), the longest-standing admin (or member) becomes owner. A team with no members left is deleted.
- Every account gets a team of one at sign-up. It works like any other team.
- An account can own at most 3 teams, counting its team of one. See [Limits](#limits).

## Limits

The database enforces these limits.

| Limit          | Value                                   | Error   |
| -------------- | --------------------------------------- | ------- |
| Members        | 10 per team, counting pending invites   | `CN001` |
| Stored files   | 200 MiB per team (209,715,200 bytes)    | `CN002` |
| Recipient rows | 50,000 per team, across all lists       | `CN003` |
| Owned teams    | 3 per account, counting the team of one | `CN005` |

`public.team_limits()` returns the values.

The owned-teams cap keeps the free plan's 1 GB of storage in reach. It applies whenever an account would become an owner: `create_team`, `transfer_ownership` and a role change to owner. Joining other teams as an admin, editor or viewer has no cap. When the last owner's account is deleted, the member who inherits the team becomes owner even past the cap, so the team is never left without one.

## Errors

The app maps errors by SQLSTATE. PostgREST returns it as `code`, with the key below as `message`. Storage returns `database error, code: CN004`.

| Code    | Message               | When                                                                                                           |
| ------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `CN000` | `not_authenticated`   | An RPC needs a signed-in user.                                                                                 |
| `CN001` | `member_limit`        | Members plus pending invites are at 10.                                                                        |
| `CN002` | `storage_limit`       | A new file would pass 200 MiB.                                                                                 |
| `CN003` | `recipient_row_limit` | New rows would pass 50,000.                                                                                    |
| `CN004` | `file_size_mismatch`  | An upload is larger than its `team_files.size`.                                                                |
| `CN005` | `team_limit`          | The account already owns 3 teams.                                                                              |
| `CN010` | `last_owner`          | The change would leave the team without an owner.                                                              |
| `CN011` | `forbidden`           | The role does not allow it. The detail says why.                                                               |
| `CN012` | `not_found`           | The team, member or design is not visible to the user.                                                         |
| `CN013` | `invalid_role`        | An invite for a role that cannot be invited.                                                                   |
| `CN020` | `invite_not_found`    | Unknown token.                                                                                                 |
| `CN021` | `invite_expired`      | The invite is older than 7 days.                                                                               |
| `CN022` | `invite_revoked`      | The invite was revoked.                                                                                        |
| `CN023` | `invite_used`         | The invite was already accepted.                                                                               |
| `CN024` | `already_member`      | The user is already in the team.                                                                               |
| `CN030` | `design_locked`       | Another user holds the lock. The detail is the holder's user ID.                                               |
| `CN031` | `lock_lost`           | On renew: another user took the lock. The detail is the holder's ID.                                           |
| `CN040` | `batch_immutable`     | Rows or photos for a batch that is no longer issuing.                                                          |
| `CN041` | `project_has_batches` | Deleting a project, or its folder, while it has batches.                                                       |
| `CN042` | `version_pinned`      | Deleting a version that a batch uses.                                                                          |
| `CN043` | `folder_cycle`        | Moving a folder into its own subtree.                                                                          |
| `CN044` | `owns_shared_teams`   | Deleting an account that is the only owner of a team with members. The detail is a JSON array of `{id, name}`. |
| `CN045` | `team_id_used`        | Creating a team with the ID of a deleted team.                                                                 |

Other errors keep their Postgres codes. RLS and missing grants give `42501`. A child in another team's parent gives `23503`. An RPC given a bad argument, such as an entity from another project, gives `22023` with the message `invalid`.

## RPCs

| Function                               | Who           | Does                                                                    |
| -------------------------------------- | ------------- | ----------------------------------------------------------------------- |
| `create_team(name, id?)`               | signed in     | Creates a team with the caller as owner.                                |
| `transfer_ownership(team_id, user_id)` | owner         | Makes the member an owner and the caller an admin.                      |
| `create_invite(team_id, role)`         | owner, admin  | Returns `invite_id`, `token` and `expires_at`. The token is shown once. |
| `revoke_invite(invite_id)`             | owner, admin  | Revokes a pending invite.                                               |
| `invite_preview(token)`                | signed in     | Team name, role, expiry and status, for the accept page.                |
| `accept_invite(token)`                 | signed in     | Joins the team. Returns `team_id` and `role`.                           |
| `acquire_design_lock(design_id)`       | editor and up | Takes or refreshes the lock for 90 seconds.                             |
| `renew_design_lock(design_id)`         | editor and up | Heartbeat. Same as acquire, but fails with `lock_lost`.                 |
| `release_design_lock(design_id)`       | holder        | Drops the caller's lock.                                                |
| `break_design_lock(design_id)`         | owner, admin  | Drops anyone's lock.                                                    |
| `team_limits()`                        | signed in     | The limits, including `owned_teams`.                                    |
| `account_deletion_check()`             | signed in     | Each of the caller's teams with `delete`, `blocks` or `leave`.          |
| `delete_my_account()`                  | signed in     | Deletes the caller's account and its teams of one. See below.           |
| `orphan_files(team_id)`                | editor and up | Hashes of objects with no `team_files` row, at most 1000. See Files.    |
| `directory_reconcile(token, team_ids)` | anon + token  | Team states and member IDs for the directory Worker. See below.         |
| `keep_alive()`                         | anyone        | Returns the server time. Used by the keep-alive workflow.               |

Members, roles and team names change through plain updates on `team_members` and `teams`. Triggers check the rules.

### Content RPCs

Writes that touch several tables go through RPCs, so they happen in one transaction. They run as the caller (`SECURITY INVOKER`), so RLS still applies, and they check the role first. Deletes return the SHA-256 of each file they left unused and removed from `team_files`; the client then removes those objects from Storage.

| Function                                                       | Who           | Does                                                                         |
| -------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------- |
| `save_design_version(design_id, label)`                        | editor and up | Snapshots the design. Keeps the newest 20 versions plus those batches use.   |
| `restore_design_version(version_id)`                           | editor and up | Saves the current document as a version, then restores the old one.          |
| `import_design(project_id, name, document, versions, id)`      | editor and up | Creates a design with its versions in one go.                                |
| `create_recipient_list(project_id, name, columns, ...)`        | editor and up | Creates a list with its rows.                                                |
| `replace_recipient_rows(list_id, rows)`                        | editor and up | Replaces the rows.                                                           |
| `append_recipient_rows(list_id, rows)`                         | editor and up | Adds rows at the end.                                                        |
| `update_recipient_row(row_id, values)`                         | editor and up | Changes one row.                                                             |
| `delete_recipient_rows(row_ids)`                               | editor and up | Deletes rows. Returns the count.                                             |
| `put_recipient_photos(list_id, photos)`                        | editor and up | Adds or replaces photos by key. Returns the photos and the released files.   |
| `delete_recipient_photos(photo_ids)`                           | editor and up | Deletes photos.                                                              |
| `delete_recipient_list(list_id)`                               | editor and up | Deletes a list with its rows and photos.                                     |
| `delete_asset(asset_id)`                                       | editor and up | Deletes an asset.                                                            |
| `delete_project(project_id)`, `delete_folder(folder_id)`       | editor and up | Deletes with all content. Fails with `CN041` while a project has batches.    |
| `release_files(team_id, hashes)`                               | editor and up | Removes `team_files` rows nothing uses. Returns the removed hashes.          |
| `create_batch(project_id, kind, status, ..., rows, photo_ids)` | owner, admin  | Creates a batch with its first rows and photos, and pins the design version. |
| `add_batch_rows(batch_id, rows, photo_ids)`                    | owner, admin  | Adds rows and photos while the batch is `draft` or `issuing`.                |
| `delete_batch(batch_id)`                                       | owner, admin  | Deletes a batch.                                                             |

A trigger bumps `projects.updated_at` when a design changes or a list or batch is added.

## Invites

- An owner or admin creates an invite. The app shows the link once; nobody can read the token later.
- The database stores only the SHA-256 of the token.
- An invite lasts 7 days and works once.
- Pending invites count towards the 10 members.

## Design locks

- An editor calls `acquire_design_lock` before editing and `renew_design_lock` about every 30 seconds.
- A lock lasts 90 seconds after the last renew.
- While another user holds a live lock, an update to `designs.document` fails with `design_locked`. Renaming still works.
- An expired lock blocks nothing. Anyone with editor rights can take it.
- Owners and admins can break a lock. A member who leaves loses their locks.

## Files

Files go in the private `team-files` bucket as `<team_id>/<sha256>`.

1. Insert a `team_files` row with the size and MIME type. This counts towards the 200 MiB limit and fails with `CN002` when the team is full.
2. Upload the object. The upload fails without the row, or when the object is larger than the row's size.
3. Objects never change. Upserts are refused.
4. To remove a file, delete the `team_files` row first, then the object. Rows still in use by an asset, a photo or a batch cannot be deleted.

Owners can delete any object in the team. Delete the team's objects before deleting the team: the database cannot remove Storage objects.

**What counts.** `team_usage.storage_bytes` is what the team stores: every object under `<team_id>/` at its stored size, plus each declared file not uploaded yet at its declared size (`private.team_stored_bytes`). Triggers on `team_files` and on `storage.objects` recount it. A row deleted without removing its object (a crash, or a client that skips step 4) leaves an object that still counts, so deleting rows cannot get a team past its limit (threat model F3).

**Leftovers.** `orphan_files(team_id)` lists objects with no row. Editors may delete those objects. The adapter (`TeamFiles.removeOrphans` in `packages/storage`) removes them when an upload hits `CN002`, then tries once more. Storing the same bytes again adopts a leftover object.

## Account deletion

`account_deletion_check()` returns what deleting the caller's account does to each team. `delete_my_account()` then, in one transaction, refuses with `CN044` if any team `blocks`, revokes the pending invites the account made, deletes the teams where it is the only member, and deletes the `auth.users` row. That cascades to the profile, memberships, design locks, sessions and identities.

The database cannot remove Storage objects, so the app (`SupabaseAccount.deleteAccount` in `packages/storage`) removes the objects of the teams it is about to delete first, while the account still owns them. If the app stops between the two steps, the account stays and the teams keep their rows without files. Objects whose team no longer exists can be found with `private.file_team(name)` and removed with the service role.

Directory entries stay: keys and published designs belong to the team (ADR 017), so issued certificates keep verifying. The deleted teams' IDs are remembered and never reused, and the directory's nightly reconcile retires their keys.

## Directory reconcile

The directory Worker retires keys of deleted teams and of members who left (threat model F5, ADR 020). Each night it calls `directory_reconcile(token, team_ids)` for up to 100 team IDs at a time. For each it returns `state` (`active`, `deleted` when the ID is in `private.deleted_teams`, or `unknown`) and `member_ids`.

The Worker holds no service-role key. The function is granted to `anon` and checks a token: its SHA-256 must be in `private.directory_reconcile_tokens`. The token opens only this read-only answer for team IDs the caller already knows (they are public in the directory). A leaked token gives member user IDs, nothing else. A leaked service-role key would give the whole database.

To set it up, make a token and store only its hash (rows can be added for a rotation and deleted after):

```sh
node -e "const c=require('crypto');const t=c.randomBytes(32).toString('base64url');console.log(t);console.log(c.createHash('sha256').update(t).digest('hex'))"
```

```sql
insert into private.directory_reconcile_tokens (token_hash) values (decode('<sha256 hex>', 'hex'));
```

Then give the token to the Worker as the `DIRECTORY_RECONCILE_TOKEN` secret.

## Realtime

These tables are in the `supabase_realtime` publication: `teams`, `team_members`, `team_invites`, `team_usage`, `folders`, `projects`, `designs`, `design_versions`, `design_locks`, `assets`, `recipient_lists`, `recipient_photos`, `batches`, `settings`.

Row tables are left out. A change to rows also updates `recipient_lists` or `batches`, which clients do watch.

RLS decides who receives inserts and updates. Supabase does not apply RLS to delete events: any signed-in subscriber can receive the primary key of a deleted row.

A delete event carries only the primary key, so a `team_id` filter matches deletes only on tables whose key includes `team_id`. The adapter's change feed listens to deletes on the other tables unfiltered, and the app treats them as hints to reload.

## Run the tests

Docker must run.

```sh
pnpm db:start        # or: pnpm exec supabase db start (Postgres only, enough for pgTAP)
pnpm db:reset        # apply the migrations
pnpm db:test         # pgTAP tests
pnpm db:test:adapter # the storage adapter against the local API, Auth, Storage and Realtime
pnpm db:stop
```

The adapter tests need the full stack, not only `db start`. They read the local keys from `supabase status` and create their own users. If port 54324 is taken, start without the mail catcher: `pnpm exec supabase start -x mailpit`.

CI runs both with `supabase start` (the services the tests need) after `pnpm test`.

After a schema change, run `pnpm db:types` to update `packages/storage/src/supabase/database.types.ts`.

## Grants

Migrations revoke the default grants. A new table or function is not reachable through the API until a migration grants it. Give every new table RLS and policies, and every `SECURITY DEFINER` function `set search_path = ''`. The tests check this.

## Auth

`config.jsonc` sets these for the local stack:

- Email and password sign-up, with email confirmation. Passwords need 8 characters.
- Magic link and one-time code. One email holds both (`templates/magic-link.html`).
- Google sign-in, off until enabled.
- Turnstile captcha, off until enabled.
- Redirects to the web app at `http://localhost:5173`.
- Local emails go to the mail catcher at http://127.0.0.1:54324.

To turn on Google or Turnstile locally, copy `.env.example` to `.env` in this folder and fill it in. The CLI reads it.

## Production

Set these in the Supabase dashboard (Authentication) or push them with `supabase config push`:

- Site URL: the web app's URL.
- Redirect URLs: the web app's URL with `/**`. `config.jsonc` has a placeholder, `https://app.certinova.example/**`.
- Email confirmations on, with a real SMTP server.
- Google: client ID and secret from Google Cloud. Add `https://<project>.supabase.co/auth/v1/callback` as the redirect URI in Google.
- Turnstile: the secret key from Cloudflare. The web app needs the site key.

Apply the migrations with `supabase db push`.

Repository secrets for GitHub Actions:

| Secret              | Used by          | Value                                      |
| ------------------- | ---------------- | ------------------------------------------ |
| `SUPABASE_URL`      | `keep-alive.yml` | `https://<project>.supabase.co`            |
| `SUPABASE_ANON_KEY` | `keep-alive.yml` | The anon or publishable key. It is public. |

Without them the keep-alive job skips, for example on forks.
