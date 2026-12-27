-- RPCs for the app's team adapter (packages/storage/src/supabase): operations that must be atomic,
-- and deletes that free unused files in the same transaction. Plus the cap on owned teams.
-- Content RPCs are SECURITY INVOKER: RLS still decides, the role checks only give clearer errors.

-- Owned teams: at most 3 per account, the team of one included --------------------------------------

create or replace function private.limit_of(name text) returns bigint
language sql immutable set search_path = '' as $$
  select case name
    when 'members' then 10
    when 'storage_bytes' then 200 * 1024 * 1024
    when 'recipient_rows' then 50000
    when 'owned_teams' then 3
  end
$$;

-- Runs when someone becomes an owner: create_team, transfer_ownership or a role change.
create function private.guard_owned_teams() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owned bigint;
begin
  if new.role <> 'owner' or (tg_op = 'UPDATE' and old.role = 'owner') then
    return new;
  end if;
  -- Server code without a user is exempt: sign-up, and an heir after an account is deleted.
  if auth.uid() is null then
    return new;
  end if;
  -- Serialise per account, so two teams cannot be taken at once.
  perform pg_advisory_xact_lock(hashtextextended('owned_teams:' || new.user_id::text, 0));
  select count(*) into owned from public.team_members m
  where m.user_id = new.user_id and m.role = 'owner' and m.team_id <> new.team_id;
  if owned >= private.limit_of('owned_teams') then
    perform private.fail('CN005', 'team_limit', 'An account owns at most 3 teams');
  end if;
  return new;
end
$$;
create trigger guard_owned_teams before insert or update of role on public.team_members
  for each row execute function private.guard_owned_teams();

drop function public.team_limits();
create function public.team_limits()
returns table (members bigint, storage_bytes bigint, recipient_rows bigint, owned_teams bigint)
-- Definer: callers cannot execute private.limit_of themselves.
language sql stable security definer set search_path = '' as $$
  select private.limit_of('members'), private.limit_of('storage_bytes'),
    private.limit_of('recipient_rows'), private.limit_of('owned_teams')
$$;

-- Helpers ------------------------------------------------------------------------------------------

-- CN000 without a user, CN012 when the team is not visible, CN011 below the role.
create function private.require_role(team uuid, min_role text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    perform private.fail('CN000', 'not_authenticated');
  end if;
  if team is null or not private.has_role(team, 'viewer') then
    perform private.fail('CN012', 'not_found');
  end if;
  if not private.has_role(team, min_role) then
    perform private.fail('CN011', 'forbidden', format('Needs the %s role', min_role));
  end if;
end
$$;

-- Editor rights in every team the rows belong to.
create function private.require_editor_in(teams uuid[]) returns void
language plpgsql stable set search_path = '' as $$
declare
  team uuid;
begin
  if auth.uid() is null then
    perform private.fail('CN000', 'not_authenticated');
  end if;
  foreach team in array coalesce(teams, '{}') loop
    perform private.require_role(team, 'editor');
  end loop;
end
$$;

create function private.invalid(detail text) returns void
language sql volatile set search_path = '' as $$
  select private.fail('22023', 'invalid', detail)
$$;

-- Deletes the team's file rows that nothing uses any more. Returns their hashes: the caller removes
-- the objects. Runs as the caller.
create function private.release_unused(team uuid, hashes text[]) returns setof text
language sql volatile set search_path = '' as $$
  delete from public.team_files f
  where f.team_id = team and f.sha256 = any (hashes)
    and not exists (select 1 from public.assets a where a.team_id = team and a.sha256 = f.sha256)
    and not exists (
      select 1 from public.recipient_photos p where p.team_id = team and p.sha256 = f.sha256)
    and not exists (
      select 1 from public.batch_photos b where b.team_id = team and b.sha256 = f.sha256)
  returning f.sha256
$$;

-- Versions kept per design, as on the device. Versions a batch uses are kept as well.
create function private.prune_versions(design uuid) returns void
language sql volatile set search_path = '' as $$
  delete from public.design_versions v
  where v.design_id = design
    and v.id not in (
      select k.id from public.design_versions k where k.design_id = design
      order by k.number desc limit 20
    )
    and not exists (select 1 from public.batches b where b.design_version_id = v.id)
$$;

create function private.snapshot_design(design uuid, reason text, label text default null)
returns public.design_versions
language plpgsql volatile set search_path = '' as $$
declare
  version public.design_versions;
begin
  insert into public.design_versions (team_id, design_id, number, reason, label, document)
  select d.team_id, d.id, 0, reason, label, d.document from public.designs d where d.id = design
  returning * into version;
  if version.id is null then
    perform private.fail('CN012', 'not_found', 'Design not found');
  end if;
  perform private.prune_versions(design);
  return version;
end
$$;

-- The newest version when it holds the current document, or else a new `issue` snapshot.
create function private.version_for_issue(design uuid) returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  latest uuid;
begin
  select v.id into latest from public.designs d
  join lateral (
    select k.id, k.document from public.design_versions k where k.design_id = d.id
    order by k.number desc limit 1
  ) v on v.document = d.document
  where d.id = design;
  if latest is not null then
    return latest;
  end if;
  return (private.snapshot_design(design, 'issue')).id;
end
$$;

-- Rows as a JSON array of string maps.
create function private.require_rows(rows jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  if rows is null then
    return '[]';
  end if;
  if jsonb_typeof(rows) <> 'array' then
    perform private.invalid('Rows must be a list');
  end if;
  return rows;
end
$$;

-- Clears the purge time and bumps updated_at (the stamp trigger), as any change to a list does.
create function private.touch_list(list uuid) returns void
language sql volatile set search_path = '' as $$
  update public.recipient_lists l set purged_at = null where l.id = list
$$;

create function private.insert_list_rows(team uuid, list uuid, rows jsonb, start integer)
returns void
language sql volatile set search_path = '' as $$
  insert into public.recipient_rows (team_id, list_id, position, "values")
  select team, list, start + (r.n - 1)::integer, r.value
  from jsonb_array_elements(rows) with ordinality as r (value, n)
  order by r.n
$$;

create function private.list_team(list uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  team uuid;
begin
  select l.team_id into team from public.recipient_lists l where l.id = list;
  if team is null then
    perform private.fail('CN012', 'not_found', 'Recipient list not found');
  end if;
  return team;
end
$$;

-- Projects show the newest work first: designs, lists and batches bump their project.
create function private.touch_project() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.projects p set updated_at = now() where p.id = new.project_id;
  return null;
end
$$;
create trigger touch_project after insert or update of name, document on public.designs
  for each row execute function private.touch_project();
create trigger touch_project after insert on public.recipient_lists
  for each row execute function private.touch_project();
create trigger touch_project after insert on public.batches
  for each row execute function private.touch_project();

-- Versions -----------------------------------------------------------------------------------------

create function public.save_design_version(design_id uuid, label text default null)
returns public.design_versions
language plpgsql volatile set search_path = '' as $$
declare
  team uuid;
begin
  select d.team_id into team from public.designs d where d.id = save_design_version.design_id;
  perform private.require_role(team, 'editor');
  return private.snapshot_design(save_design_version.design_id, 'manual', label);
end
$$;

create function public.restore_design_version(version_id uuid) returns public.designs
language plpgsql volatile set search_path = '' as $$
declare
  version public.design_versions;
  design public.designs;
begin
  select * into version from public.design_versions v where v.id = restore_design_version.version_id;
  perform private.require_role(version.team_id, 'editor');
  perform private.snapshot_design(version.design_id, 'restore');
  update public.designs d set document = version.document where d.id = version.design_id
  returning * into design;
  return design;
end
$$;

-- A design with its saved versions, oldest first ({ reason, label, document }), numbered here.
create function public.import_design(
  project_id uuid, name text, document jsonb, versions jsonb default '[]', id uuid default null
) returns public.designs
language plpgsql volatile set search_path = '' as $$
#variable_conflict use_variable
declare
  team uuid;
  design public.designs;
  version jsonb;
begin
  select p.team_id into team from public.projects p where p.id = import_design.project_id;
  perform private.require_role(team, 'editor');
  if versions is null or jsonb_typeof(versions) <> 'array' then
    perform private.invalid('Versions must be a list');
  end if;
  insert into public.designs (id, team_id, project_id, name, document)
  values (coalesce(import_design.id, private.uuid_v7()), team, project_id, name, document)
  returning * into design;
  for version in select v.value from jsonb_array_elements(versions) with ordinality v
    order by v.ordinality
  loop
    insert into public.design_versions (team_id, design_id, number, reason, label, document)
    values (team, design.id, 0, version ->> 'reason', version ->> 'label', version -> 'document');
  end loop;
  perform private.prune_versions(design.id);
  return design;
end
$$;

-- Recipient lists ----------------------------------------------------------------------------------

create function public.create_recipient_list(
  project_id uuid, name text, columns jsonb, field_map jsonb default '{}', source jsonb default null,
  rows jsonb default '[]', id uuid default null
) returns public.recipient_lists
language plpgsql volatile set search_path = '' as $$
#variable_conflict use_variable
declare
  team uuid;
  list public.recipient_lists;
begin
  select p.team_id into team from public.projects p where p.id = create_recipient_list.project_id;
  perform private.require_role(team, 'editor');
  insert into public.recipient_lists (id, team_id, project_id, name, columns, field_map, source)
  values (coalesce(create_recipient_list.id, private.uuid_v7()), team, project_id, name, columns,
    coalesce(field_map, '{}'), source)
  returning * into list;
  perform private.insert_list_rows(team, list.id, private.require_rows(rows), 0);
  select * into list from public.recipient_lists l where l.id = list.id;
  return list;
end
$$;

create function public.replace_recipient_rows(list_id uuid, rows jsonb)
returns public.recipient_lists
language plpgsql volatile set search_path = '' as $$
declare
  team uuid := private.list_team(replace_recipient_rows.list_id);
  list public.recipient_lists;
begin
  perform private.require_role(team, 'editor');
  delete from public.recipient_rows r where r.list_id = replace_recipient_rows.list_id;
  perform private.insert_list_rows(team, replace_recipient_rows.list_id, private.require_rows(rows), 0);
  perform private.touch_list(replace_recipient_rows.list_id);
  select * into list from public.recipient_lists l where l.id = replace_recipient_rows.list_id;
  return list;
end
$$;

create function public.append_recipient_rows(list_id uuid, rows jsonb)
returns public.recipient_lists
language plpgsql volatile set search_path = '' as $$
declare
  team uuid := private.list_team(append_recipient_rows.list_id);
  start integer;
  list public.recipient_lists;
begin
  perform private.require_role(team, 'editor');
  -- Lock the list: two appends at once must not share positions.
  perform 1 from public.recipient_lists l where l.id = append_recipient_rows.list_id for update;
  select coalesce(max(r.position), -1) + 1 into start
  from public.recipient_rows r where r.list_id = append_recipient_rows.list_id;
  perform private.insert_list_rows(team, append_recipient_rows.list_id, private.require_rows(rows), start);
  perform private.touch_list(append_recipient_rows.list_id);
  select * into list from public.recipient_lists l where l.id = append_recipient_rows.list_id;
  return list;
end
$$;

create function public.update_recipient_row(row_id uuid, "values" jsonb)
returns public.recipient_rows
language plpgsql volatile set search_path = '' as $$
declare
  target public.recipient_rows;
begin
  select * into target from public.recipient_rows r where r.id = update_recipient_row.row_id;
  perform private.require_role(target.team_id, 'editor');
  update public.recipient_rows r set "values" = update_recipient_row."values"
  where r.id = update_recipient_row.row_id
  returning * into target;
  perform private.touch_list(target.list_id);
  return target;
end
$$;

create function public.delete_recipient_rows(row_ids uuid[]) returns integer
language plpgsql volatile set search_path = '' as $$
declare
  lists uuid[];
  deleted integer;
begin
  perform private.require_editor_in(array(
    select distinct r.team_id from public.recipient_rows r where r.id = any (row_ids)));
  with gone as (
    delete from public.recipient_rows r where r.id = any (row_ids) returning r.list_id
  )
  select array_agg(distinct gone.list_id), count(*) into lists, deleted from gone;
  perform private.touch_list(l) from unnest(coalesce(lists, '{}')) l;
  return deleted;
end
$$;

-- Adds or replaces photos by file key ({ fileName, fileKey, mime, size, width, height, sha256 }).
-- The files must exist. Returns { photos, released }: released file hashes need their objects removed.
create function public.put_recipient_photos(list_id uuid, photos jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
#variable_conflict use_column
declare
  team uuid := private.list_team(put_recipient_photos.list_id);
  old_hashes text[];
  stored jsonb;
  released text[];
begin
  perform private.require_role(team, 'editor');
  if photos is null or jsonb_typeof(photos) <> 'array' then
    perform private.invalid('Photos must be a list');
  end if;
  select array_agg(distinct p.sha256) into old_hashes from public.recipient_photos p
  where p.list_id = put_recipient_photos.list_id
    and p.file_key in (select e ->> 'fileKey' from jsonb_array_elements(photos) e);

  insert into public.recipient_photos as p
    (team_id, list_id, file_key, file_name, mime, size, width, height, sha256)
  select distinct on (e ->> 'fileKey') team, put_recipient_photos.list_id, e ->> 'fileKey',
    e ->> 'fileName', e ->> 'mime', (e ->> 'size')::bigint, (e ->> 'width')::integer,
    (e ->> 'height')::integer, e ->> 'sha256'
  from jsonb_array_elements(photos) with ordinality as x (e, n)
  order by e ->> 'fileKey', n desc
  on conflict (list_id, file_key) do update set file_name = excluded.file_name,
    mime = excluded.mime, size = excluded.size, width = excluded.width, height = excluded.height,
    sha256 = excluded.sha256;

  perform private.touch_list(put_recipient_photos.list_id);
  select coalesce(jsonb_agg(to_jsonb(p) order by p.file_key), '[]') into stored
  from public.recipient_photos p
  where p.list_id = put_recipient_photos.list_id
    and p.file_key in (select e ->> 'fileKey' from jsonb_array_elements(photos) e);
  select array_agg(h) into released from private.release_unused(team, old_hashes) h;
  return jsonb_build_object('photos', stored, 'released', coalesce(to_jsonb(released), '[]'));
end
$$;

create function public.delete_recipient_photos(photo_ids uuid[]) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  teams uuid[];
  lists uuid[];
  hashes text[];
begin
  perform private.require_editor_in(array(
    select distinct p.team_id from public.recipient_photos p where p.id = any (photo_ids)));
  with d as (
    delete from public.recipient_photos p where p.id = any (photo_ids)
    returning p.team_id, p.list_id, p.sha256
  )
  select array_agg(distinct d.team_id), array_agg(distinct d.list_id), array_agg(distinct d.sha256)
  into teams, lists, hashes from d;
  perform private.touch_list(l) from unnest(coalesce(lists, '{}')) l;
  return query select private.release_unused(t, hashes) from unnest(coalesce(teams, '{}')) t;
end
$$;

-- Deletes that free files ---------------------------------------------------------------------------

create function public.delete_recipient_list(list_id uuid) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  team uuid;
  hashes text[];
begin
  select l.team_id into team from public.recipient_lists l where l.id = delete_recipient_list.list_id;
  if team is null then
    return;
  end if;
  perform private.require_role(team, 'editor');
  select array_agg(distinct p.sha256) into hashes from public.recipient_photos p
  where p.list_id = delete_recipient_list.list_id;
  delete from public.recipient_lists l where l.id = delete_recipient_list.list_id;
  return query select private.release_unused(team, hashes);
end
$$;

create function public.delete_asset(asset_id uuid) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  asset public.assets;
begin
  select * into asset from public.assets a where a.id = delete_asset.asset_id;
  if asset.id is null then
    return;
  end if;
  perform private.require_role(asset.team_id, 'editor');
  delete from public.assets a where a.id = asset.id;
  return query select private.release_unused(asset.team_id, array[asset.sha256]);
end
$$;

create function public.delete_batch(batch_id uuid) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  team uuid;
  hashes text[];
begin
  select b.team_id into team from public.batches b where b.id = delete_batch.batch_id;
  if team is null then
    return;
  end if;
  perform private.require_role(team, 'admin');
  select array_agg(distinct p.sha256) into hashes from public.batch_photos p
  where p.batch_id = delete_batch.batch_id;
  delete from public.batches b where b.id = delete_batch.batch_id;
  return query select private.release_unused(team, hashes);
end
$$;

-- Photos of the lists in these projects, before they go.
create function private.project_photo_hashes(projects uuid[]) returns text[]
language sql stable set search_path = '' as $$
  select array_agg(distinct p.sha256) from public.recipient_photos p
  join public.recipient_lists l on l.id = p.list_id
  where l.project_id = any (projects)
$$;

create function public.delete_project(project_id uuid) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  team uuid;
  hashes text[];
begin
  select p.team_id into team from public.projects p where p.id = delete_project.project_id;
  if team is null then
    return;
  end if;
  perform private.require_role(team, 'editor');
  hashes := private.project_photo_hashes(array[delete_project.project_id]);
  delete from public.projects p where p.id = delete_project.project_id;
  return query select private.release_unused(team, hashes);
end
$$;

create function public.delete_folder(folder_id uuid) returns setof text
language plpgsql volatile set search_path = '' as $$
declare
  team uuid;
  projects uuid[];
  hashes text[];
begin
  select f.team_id into team from public.folders f where f.id = delete_folder.folder_id;
  if team is null then
    return;
  end if;
  perform private.require_role(team, 'editor');
  with recursive tree as (
    select f.id from public.folders f where f.id = delete_folder.folder_id
    union
    select f.id from public.folders f join tree on f.parent_id = tree.id
  )
  select array_agg(p.id) into projects from public.projects p where p.folder_id in (select id from tree);
  hashes := private.project_photo_hashes(coalesce(projects, '{}'));
  delete from public.folders f where f.id = delete_folder.folder_id;
  return query select private.release_unused(team, hashes);
end
$$;

-- Files left behind by a failed upload or copy.
create function public.release_files(team_id uuid, hashes text[]) returns setof text
language plpgsql volatile set search_path = '' as $$
begin
  perform private.require_role(release_files.team_id, 'editor');
  return query select private.release_unused(release_files.team_id, hashes);
end
$$;

-- Batches ------------------------------------------------------------------------------------------

-- Rows: [{ values, record?, signature? }], bytes as `\x` hex text. Photo IDs as on the device.
create function private.add_batch_content(batch public.batches, rows jsonb, photo_ids uuid[])
returns void
language plpgsql volatile set search_path = '' as $$
declare
  found_count integer;
begin
  insert into public.batch_rows (team_id, batch_id, position, "values", record, signature)
  select batch.team_id, batch.id, batch.row_count + (r.n - 1)::integer, r.value -> 'values',
    (r.value ->> 'record')::bytea, (r.value ->> 'signature')::bytea
  from jsonb_array_elements(private.require_rows(rows)) with ordinality as r (value, n)
  order by r.n;

  if coalesce(cardinality(photo_ids), 0) = 0 then
    return;
  end if;
  select count(*) into found_count from public.recipient_photos p
  where p.id = any (photo_ids);
  if found_count <> (select count(distinct i) from unnest(photo_ids) i) then
    perform private.fail('CN012', 'not_found', 'Recipient photo not found');
  end if;
  if exists (
    select 1 from public.recipient_photos p join public.recipient_lists l on l.id = p.list_id
    where p.id = any (photo_ids) and l.project_id <> batch.project_id
  ) then
    perform private.invalid('Photo is in another project');
  end if;
  insert into public.batch_photos
    (team_id, batch_id, file_key, file_name, mime, size, width, height, sha256)
  select batch.team_id, batch.id, p.file_key, p.file_name, p.mime, p.size, p.width, p.height, p.sha256
  from public.recipient_photos p where p.id = any (photo_ids)
  order by p.file_key, p.id
  on conflict (batch_id, file_key) do nothing;
end
$$;

-- Creates a batch with its design version, rows and photos in one transaction. A batch created as
-- issued, failed or cancelled gets its rows first, then its status.
create function public.create_batch(
  project_id uuid, kind text, status text default 'draft', design_id uuid default null,
  recipient_list_id uuid default null, key_id uuid default null, options jsonb default null,
  rows jsonb default '[]', photo_ids uuid[] default '{}', id uuid default null
) returns public.batches
language plpgsql volatile set search_path = '' as $$
#variable_conflict use_variable
declare
  team uuid;
  version uuid;
  batch public.batches;
begin
  select p.team_id into team from public.projects p where p.id = create_batch.project_id;
  perform private.require_role(team, 'admin');
  if design_id is not null then
    if not exists (
      select 1 from public.designs d where d.id = design_id and d.project_id = create_batch.project_id
    ) then
      perform private.invalid('Design is in another project');
    end if;
    version := private.version_for_issue(design_id);
  end if;
  if recipient_list_id is not null and not exists (
    select 1 from public.recipient_lists l
    where l.id = recipient_list_id and l.project_id = create_batch.project_id
  ) then
    perform private.invalid('Recipient list is in another project');
  end if;

  insert into public.batches (id, team_id, project_id, design_id, design_version_id,
    recipient_list_id, key_id, kind, status, options)
  values (coalesce(create_batch.id, private.uuid_v7()), team, project_id, design_id, version,
    recipient_list_id, key_id, kind,
    case when status in ('draft', 'issuing') then status else 'issuing' end, options)
  returning * into batch;
  perform private.add_batch_content(batch, rows, photo_ids);
  update public.batches b set status = create_batch.status where b.id = batch.id
  returning * into batch;
  return batch;
end
$$;

create function public.add_batch_rows(batch_id uuid, rows jsonb, photo_ids uuid[] default '{}')
returns public.batches
language plpgsql volatile set search_path = '' as $$
declare
  batch public.batches;
begin
  select * into batch from public.batches b where b.id = add_batch_rows.batch_id for update;
  perform private.require_role(batch.team_id, 'admin');
  perform private.add_batch_content(batch, rows, photo_ids);
  select * into batch from public.batches b where b.id = add_batch_rows.batch_id;
  return batch;
end
$$;

-- Grants -------------------------------------------------------------------------------------------

revoke execute on function private.guard_owned_teams(), private.require_role(uuid, text),
  private.invalid(text), private.release_unused(uuid, text[]), private.prune_versions(uuid),
  private.snapshot_design(uuid, text, text), private.version_for_issue(uuid),
  private.require_rows(jsonb), private.touch_list(uuid),
  private.insert_list_rows(uuid, uuid, jsonb, integer), private.list_team(uuid),
  private.touch_project(), private.project_photo_hashes(uuid[]),
  private.add_batch_content(public.batches, jsonb, uuid[]), private.require_editor_in(uuid[])
  from public;
grant execute on all functions in schema private to service_role;
-- Called by the invoker RPCs below, as the caller.
grant execute on function private.require_role(uuid, text), private.invalid(text),
  private.release_unused(uuid, text[]), private.prune_versions(uuid),
  private.snapshot_design(uuid, text, text), private.version_for_issue(uuid),
  private.require_rows(jsonb), private.touch_list(uuid),
  private.insert_list_rows(uuid, uuid, jsonb, integer), private.list_team(uuid),
  private.project_photo_hashes(uuid[]), private.add_batch_content(public.batches, jsonb, uuid[]),
  private.require_editor_in(uuid[]) to authenticated;

revoke execute on function public.team_limits(), public.save_design_version(uuid, text),
  public.restore_design_version(uuid), public.import_design(uuid, text, jsonb, jsonb, uuid),
  public.create_recipient_list(uuid, text, jsonb, jsonb, jsonb, jsonb, uuid),
  public.replace_recipient_rows(uuid, jsonb), public.append_recipient_rows(uuid, jsonb),
  public.update_recipient_row(uuid, jsonb), public.delete_recipient_rows(uuid[]),
  public.put_recipient_photos(uuid, jsonb), public.delete_recipient_photos(uuid[]),
  public.delete_recipient_list(uuid), public.delete_asset(uuid), public.delete_batch(uuid),
  public.delete_project(uuid), public.delete_folder(uuid), public.release_files(uuid, text[]),
  public.create_batch(uuid, text, text, uuid, uuid, uuid, jsonb, jsonb, uuid[], uuid),
  public.add_batch_rows(uuid, jsonb, uuid[])
  from public, anon;
grant execute on function public.team_limits(), public.save_design_version(uuid, text),
  public.restore_design_version(uuid), public.import_design(uuid, text, jsonb, jsonb, uuid),
  public.create_recipient_list(uuid, text, jsonb, jsonb, jsonb, jsonb, uuid),
  public.replace_recipient_rows(uuid, jsonb), public.append_recipient_rows(uuid, jsonb),
  public.update_recipient_row(uuid, jsonb), public.delete_recipient_rows(uuid[]),
  public.put_recipient_photos(uuid, jsonb), public.delete_recipient_photos(uuid[]),
  public.delete_recipient_list(uuid), public.delete_asset(uuid), public.delete_batch(uuid),
  public.delete_project(uuid), public.delete_folder(uuid), public.release_files(uuid, text[]),
  public.create_batch(uuid, text, text, uuid, uuid, uuid, jsonb, jsonb, uuid[], uuid),
  public.add_batch_rows(uuid, jsonb, uuid[])
  to authenticated;
