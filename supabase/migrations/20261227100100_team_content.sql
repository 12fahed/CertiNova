-- Team content: the same entities as the device schema (packages/storage/src/schema/migrations.ts).
-- Every row carries team_id. Composite foreign keys keep a child in its parent's team.

create table public.folders (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  parent_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, id),
  foreign key (team_id, parent_id) references public.folders (team_id, id) on delete cascade
);
create index folders_team_parent on public.folders (team_id, parent_id);
create index folders_parent on public.folders (parent_id);

create table public.projects (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  folder_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, id),
  foreign key (team_id, folder_id) references public.folders (team_id, id) on delete cascade
);
create index projects_team_folder on public.projects (team_id, folder_id);
create index projects_folder on public.projects (folder_id);

create table public.designs (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  project_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  document jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, id),
  foreign key (team_id, project_id) references public.projects (team_id, id) on delete cascade
);
create index designs_project on public.designs (project_id);
create index designs_team on public.designs (team_id);

create table public.design_versions (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  design_id uuid not null,
  number integer not null,
  reason text not null check (reason in ('manual', 'issue', 'restore')),
  label text check (char_length(label) <= 200),
  document jsonb not null,
  created_at timestamptz not null default now(),
  unique (team_id, id),
  unique (design_id, number),
  foreign key (team_id, design_id) references public.designs (team_id, id) on delete cascade
);
create index design_versions_team on public.design_versions (team_id);

-- One row per stored file. The object is `<team_id>/<sha256>` in the team-files bucket.
create table public.team_files (
  team_id uuid not null references public.teams (id) on delete cascade,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint not null check (size between 1 and 52428800),
  mime text not null check (char_length(mime) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (team_id, sha256)
);

create table public.assets (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('template', 'image', 'font')),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size bigint not null,
  sha256 text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (team_id, sha256) references public.team_files (team_id, sha256)
);
create index assets_team_kind on public.assets (team_id, kind);
create index assets_team_sha256 on public.assets (team_id, sha256);

create table public.recipient_lists (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  project_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  columns jsonb not null check (jsonb_typeof(columns) = 'array'),
  field_map jsonb not null default '{}' check (jsonb_typeof(field_map) = 'object'),
  source jsonb check (jsonb_typeof(source) = 'object'),
  -- Kept by triggers; writes from the client are ignored.
  row_count integer not null default 0,
  photo_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  purged_at timestamptz,
  unique (team_id, id),
  foreign key (team_id, project_id) references public.projects (team_id, id) on delete cascade
);
create index recipient_lists_project on public.recipient_lists (project_id);
create index recipient_lists_team on public.recipient_lists (team_id);

create table public.recipient_rows (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  list_id uuid not null,
  position integer not null,
  "values" jsonb not null check (jsonb_typeof("values") = 'object'),
  foreign key (team_id, list_id) references public.recipient_lists (team_id, id) on delete cascade
);
create index recipient_rows_list_position on public.recipient_rows (list_id, position);
create index recipient_rows_team on public.recipient_rows (team_id);

create table public.recipient_photos (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  list_id uuid not null,
  file_key text not null check (char_length(file_key) between 1 and 300),
  file_name text not null check (char_length(file_name) between 1 and 300),
  mime text not null,
  size bigint not null,
  width integer not null,
  height integer not null,
  sha256 text not null,
  created_at timestamptz not null default now(),
  unique (list_id, file_key),
  foreign key (team_id, list_id) references public.recipient_lists (team_id, id) on delete cascade,
  foreign key (team_id, sha256) references public.team_files (team_id, sha256)
);
create index recipient_photos_team_sha256 on public.recipient_photos (team_id, sha256);

create table public.batches (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  project_id uuid not null,
  design_id uuid,
  design_version_id uuid,
  recipient_list_id uuid,
  -- Signing keys come in P8.
  key_id uuid,
  kind text not null check (kind in ('plain', 'sample', 'verifiable')),
  status text not null check (status in ('draft', 'issuing', 'issued', 'failed', 'cancelled')),
  row_count integer not null default 0,
  options jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  purged_at timestamptz,
  unique (team_id, id),
  foreign key (team_id, project_id) references public.projects (team_id, id) on delete cascade,
  foreign key (team_id, design_id) references public.designs (team_id, id)
    on delete set null (design_id),
  foreign key (team_id, design_version_id) references public.design_versions (team_id, id)
    on delete set null (design_version_id),
  foreign key (team_id, recipient_list_id) references public.recipient_lists (team_id, id)
    on delete set null (recipient_list_id)
);
create index batches_project_created on public.batches (project_id, created_at);
create index batches_team on public.batches (team_id);
create index batches_design on public.batches (design_id);
create index batches_design_version on public.batches (design_version_id);
create index batches_recipient_list on public.batches (recipient_list_id);

create table public.batch_rows (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  batch_id uuid not null,
  position integer not null,
  "values" jsonb not null check (jsonb_typeof("values") = 'object'),
  record bytea check (octet_length(record) <= 65536),
  signature bytea check (octet_length(signature) <= 65536),
  foreign key (team_id, batch_id) references public.batches (team_id, id) on delete cascade
);
create index batch_rows_batch_position on public.batch_rows (batch_id, position);
create index batch_rows_team on public.batch_rows (team_id);

create table public.batch_photos (
  team_id uuid not null references public.teams (id) on delete cascade,
  batch_id uuid not null,
  file_key text not null,
  file_name text not null,
  mime text not null,
  size bigint not null,
  width integer not null,
  height integer not null,
  sha256 text not null,
  primary key (batch_id, file_key),
  foreign key (team_id, batch_id) references public.batches (team_id, id) on delete cascade,
  foreign key (team_id, sha256) references public.team_files (team_id, sha256)
);
create index batch_photos_team_sha256 on public.batch_photos (team_id, sha256);

create table public.settings (
  team_id uuid not null references public.teams (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (team_id, key)
);

create table public.design_locks (
  design_id uuid primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  holder uuid not null references auth.users (id) on delete cascade,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (team_id, design_id) references public.designs (team_id, id) on delete cascade
);
create index design_locks_team on public.design_locks (team_id);
create index design_locks_holder on public.design_locks (holder);

-- Timestamps and team_id ---------------------------------------------------------------------------

create function private.stamp_created() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  return new;
end
$$;

create function private.stamp_updated() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array['folders', 'projects', 'designs', 'assets', 'recipient_lists', 'batches']
  loop
    execute format(
      'create trigger stamp before insert or update on public.%I
         for each row execute function private.stamp()', t);
  end loop;
  foreach t in array array['design_versions', 'team_files'] loop
    execute format(
      'create trigger stamp before insert or update on public.%I
         for each row execute function private.stamp_created()', t);
  end loop;
  execute 'create trigger stamp before insert or update on public.settings
    for each row execute function private.stamp_updated()';
  foreach t in array array[
    'folders', 'projects', 'designs', 'design_versions', 'assets', 'recipient_lists',
    'recipient_rows', 'recipient_photos', 'batches', 'batch_rows', 'settings'
  ] loop
    execute format(
      'create trigger keep_team_id before update on public.%I
         for each row execute function private.keep_team_id()', t);
  end loop;
end
$$;

-- "When these bytes were stored under this key."
create function private.stamp_photo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.sha256 = old.sha256 then
    new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  if tg_op = 'UPDATE' and new.list_id <> old.list_id then
    perform private.fail('CN011', 'forbidden', 'A photo cannot move to another list');
  end if;
  return new;
end
$$;
create trigger stamp before insert or update on public.recipient_photos
  for each row execute function private.stamp_photo();

-- Folders ------------------------------------------------------------------------------------------

create function private.guard_folder_parent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select f.id, f.parent_id from public.folders f where f.id = new.parent_id
      union
      select f.id, f.parent_id from public.folders f join up on f.id = up.parent_id
    )
    select 1 from up where up.id = new.id
  ) then
    perform private.fail('CN043', 'folder_cycle', 'A folder cannot move into itself');
  end if;
  return new;
end
$$;
create trigger guard_parent before update of parent_id on public.folders
  for each row execute function private.guard_folder_parent();

-- Projects with batches are removed by an admin: delete the batches first -------------------------

create function private.guard_project_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.teams t where t.id = old.team_id)
    and exists (select 1 from public.batches b where b.project_id = old.id) then
    perform private.fail('CN041', 'project_has_batches', 'Delete the project''s batches first');
  end if;
  return old;
end
$$;
create trigger guard_delete before delete on public.projects
  for each row execute function private.guard_project_delete();

-- Designs: soft lock, version numbers and pinned versions -----------------------------------------

create function private.guard_design_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  holder uuid;
begin
  if uid is null or new.document is not distinct from old.document then
    return new;
  end if;
  select l.holder into holder from public.design_locks l
  where l.design_id = old.id and l.holder <> uid and l.expires_at > now();
  if holder is not null then
    perform private.fail('CN030', 'design_locked', holder::text);
  end if;
  return new;
end
$$;
create trigger guard_lock before update on public.designs
  for each row execute function private.guard_design_lock();

create function private.number_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.designs d where d.id = new.design_id for update;
  select coalesce(max(v.number), 0) + 1 into new.number
  from public.design_versions v where v.design_id = new.design_id;
  return new;
end
$$;
create trigger number before insert on public.design_versions
  for each row execute function private.number_version();

create function private.guard_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.design_id <> old.design_id or new.number <> old.number or new.reason <> old.reason
      or new.document is distinct from old.document then
      perform private.fail('CN011', 'forbidden', 'Only the label of a version can change');
    end if;
    return new;
  end if;
  if exists (select 1 from public.teams t where t.id = old.team_id)
    and exists (select 1 from public.designs d where d.id = old.design_id)
    and exists (select 1 from public.batches b where b.design_version_id = old.id) then
    perform private.fail('CN042', 'version_pinned', 'A batch uses this version');
  end if;
  return case tg_op when 'DELETE' then old else new end;
end
$$;
create trigger guard before update or delete on public.design_versions
  for each row execute function private.guard_version();

-- Usage: stored bytes ------------------------------------------------------------------------------

create function private.count_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  used bigint;
begin
  if tg_op = 'INSERT' then
    update public.team_usage u
    set storage_bytes = u.storage_bytes + new.size, updated_at = now()
    where u.team_id = new.team_id
    returning u.storage_bytes into used;
    if used > private.limit_of('storage_bytes') then
      perform private.fail('CN002', 'storage_limit', 'The team''s files would exceed 200 MB');
    end if;
  else
    update public.team_usage u
    set storage_bytes = greatest(u.storage_bytes - old.size, 0), updated_at = now()
    where u.team_id = old.team_id;
  end if;
  return null;
end
$$;
create trigger count after insert or delete on public.team_files
  for each row execute function private.count_file();

-- Usage: recipient rows, and the counts on each list ------------------------------------------------

create function private.guard_list_counts() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Only the count triggers below (nested, depth > 1) set the counts.
  if tg_op = 'INSERT' then
    new.row_count := 0;
    new.photo_count := 0;
  elsif pg_trigger_depth() = 1 then
    new.row_count := old.row_count;
    new.photo_count := old.photo_count;
  end if;
  return new;
end
$$;
create trigger guard_counts before insert or update on public.recipient_lists
  for each row execute function private.guard_list_counts();

create function private.guard_row_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.list_id <> old.list_id then
    perform private.fail('CN011', 'forbidden', 'A row cannot move to another list');
  end if;
  return new;
end
$$;
create trigger guard_list before update on public.recipient_rows
  for each row execute function private.guard_row_list();

create function private.count_rows_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.recipient_lists l set row_count = l.row_count + d.n
  from (select list_id, count(*) as n from new_rows group by list_id) d
  where l.id = d.list_id;

  with d as (select team_id, count(*) as n from new_rows group by team_id)
  update public.team_usage u set recipient_rows = u.recipient_rows + d.n, updated_at = now()
  from d where u.team_id = d.team_id;

  if exists (
    select 1 from public.team_usage u
    where u.team_id in (select team_id from new_rows)
      and u.recipient_rows > private.limit_of('recipient_rows')
  ) then
    perform private.fail('CN003', 'recipient_row_limit', 'A team holds at most 50,000 recipient rows');
  end if;
  return null;
end
$$;
create trigger count_added after insert on public.recipient_rows
  referencing new table as new_rows
  for each statement execute function private.count_rows_added();

create function private.count_rows_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.recipient_lists l set row_count = greatest(l.row_count - d.n, 0)
  from (select list_id, count(*) as n from old_rows group by list_id) d
  where l.id = d.list_id;

  with d as (select team_id, count(*) as n from old_rows group by team_id)
  update public.team_usage u
  set recipient_rows = greatest(u.recipient_rows - d.n, 0), updated_at = now()
  from d where u.team_id = d.team_id;
  return null;
end
$$;
create trigger count_removed after delete on public.recipient_rows
  referencing old table as old_rows
  for each statement execute function private.count_rows_removed();

create function private.count_photos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.recipient_lists l set photo_count = l.photo_count + d.n
    from (select list_id, count(*) as n from new_rows group by list_id) d
    where l.id = d.list_id;
  else
    update public.recipient_lists l set photo_count = greatest(l.photo_count - d.n, 0)
    from (select list_id, count(*) as n from old_rows group by list_id) d
    where l.id = d.list_id;
  end if;
  return null;
end
$$;
create trigger count_added after insert on public.recipient_photos
  referencing new table as new_rows
  for each statement execute function private.count_photos();
create trigger count_removed after delete on public.recipient_photos
  referencing old table as old_rows
  for each statement execute function private.count_photos();

-- Batches: immutable once created, apart from status and purge -------------------------------------

create function private.guard_batch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.row_count := 0;
    new.purged_at := null;
    return new;
  end if;
  -- Nested updates come from the row counter and from ON DELETE SET NULL.
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  if (to_jsonb(new) - array['status', 'purged_at', 'updated_at'])
    is distinct from (to_jsonb(old) - array['status', 'purged_at', 'updated_at']) then
    perform private.fail('CN040', 'batch_immutable', 'Only the status and purge time change');
  end if;
  if old.purged_at is not null then
    new.purged_at := old.purged_at;
  elsif new.purged_at is not null then
    new.purged_at := now();
  end if;
  return new;
end
$$;
create trigger guard before insert or update on public.batches
  for each row execute function private.guard_batch();

create function private.add_batch_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.batches b
    where b.id in (select batch_id from new_rows) and b.status not in ('draft', 'issuing')
  ) then
    perform private.fail('CN040', 'batch_immutable', 'Rows are added only while issuing');
  end if;
  if tg_table_name = 'batch_rows' then
    update public.batches b set row_count = b.row_count + d.n
    from (select batch_id, count(*) as n from new_rows group by batch_id) d
    where b.id = d.batch_id;
  end if;
  return null;
end
$$;
create trigger add_rows after insert on public.batch_rows
  referencing new table as new_rows
  for each statement execute function private.add_batch_rows();
create trigger add_rows after insert on public.batch_photos
  referencing new table as new_rows
  for each statement execute function private.add_batch_rows();

-- Locks: acquire, renew, release, break ------------------------------------------------------------

create function private.take_lock(design uuid, taken_code text, taken_message text)
returns public.design_locks
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  team uuid;
  held public.design_locks;
begin
  select d.team_id into team from public.designs d where d.id = design;
  if team is null or not private.has_role(team, 'viewer') then
    perform private.fail('CN012', 'not_found', 'Design not found');
  end if;
  if not private.has_role(team, 'editor') then
    perform private.fail('CN011', 'forbidden', 'Viewers cannot edit designs');
  end if;

  insert into public.design_locks as l (design_id, team_id, holder, acquired_at, expires_at)
  values (design, team, uid, now(), now() + interval '90 seconds')
  on conflict (design_id) do update
    set holder = excluded.holder,
        acquired_at = case when l.holder = excluded.holder and l.expires_at > now()
          then l.acquired_at else excluded.acquired_at end,
        expires_at = excluded.expires_at
    where l.holder = excluded.holder or l.expires_at <= now()
  returning * into held;

  if held.design_id is null then
    select l.holder into uid from public.design_locks l where l.design_id = design;
    perform private.fail(taken_code, taken_message, uid::text);
  end if;
  return held;
end
$$;

create function public.acquire_design_lock(design_id uuid) returns public.design_locks
language sql security definer set search_path = '' as $$
  select * from private.take_lock(design_id, 'CN030', 'design_locked')
$$;

create function public.renew_design_lock(design_id uuid) returns public.design_locks
language sql security definer set search_path = '' as $$
  select * from private.take_lock(design_id, 'CN031', 'lock_lost')
$$;

create function public.release_design_lock(design_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  delete from public.design_locks l
  where l.design_id = release_design_lock.design_id and l.holder = uid;
  return found;
end
$$;

create function public.break_design_lock(design_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  team uuid;
begin
  perform private.require_user();
  select l.team_id into team from public.design_locks l
  where l.design_id = break_design_lock.design_id;
  if team is null then
    return false;
  end if;
  if not private.has_role(team, 'admin') then
    perform private.fail('CN011', 'forbidden', 'Only owners and admins break a lock');
  end if;
  delete from public.design_locks l where l.design_id = break_design_lock.design_id;
  return true;
end
$$;

-- Lose locks with the membership.
create function private.release_member_locks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.design_locks l where l.team_id = old.team_id and l.holder = old.user_id;
  return null;
end
$$;
create trigger release_locks after delete on public.team_members
  for each row execute function private.release_member_locks();

-- Row-level security -------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'folders', 'projects', 'designs', 'design_versions', 'team_files', 'assets', 'recipient_lists',
    'recipient_rows', 'recipient_photos', 'batches', 'batch_rows', 'batch_photos', 'settings',
    'design_locks'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format(
      'create policy "members read" on public.%I for select to authenticated
         using (team_id = any ((select private.teams_with_role(''viewer''))::uuid[]))', t);
  end loop;

  -- Editors write the work.
  foreach t in array array[
    'folders', 'projects', 'designs', 'design_versions', 'team_files', 'assets', 'recipient_lists',
    'recipient_rows', 'recipient_photos', 'settings'
  ] loop
    execute format(
      'create policy "editors insert" on public.%I for insert to authenticated
         with check (team_id = any ((select private.teams_with_role(''editor''))::uuid[]))', t);
    execute format(
      'create policy "editors update" on public.%I for update to authenticated
         using (team_id = any ((select private.teams_with_role(''editor''))::uuid[]))
         with check (team_id = any ((select private.teams_with_role(''editor''))::uuid[]))', t);
    execute format(
      'create policy "editors delete" on public.%I for delete to authenticated
         using (team_id = any ((select private.teams_with_role(''editor''))::uuid[]))', t);
  end loop;

  -- Owners and admins issue.
  foreach t in array array['batches', 'batch_rows', 'batch_photos'] loop
    execute format(
      'create policy "issuers insert" on public.%I for insert to authenticated
         with check (team_id = any ((select private.teams_with_role(''admin''))::uuid[]))', t);
    execute format(
      'create policy "issuers delete" on public.%I for delete to authenticated
         using (team_id = any ((select private.teams_with_role(''admin''))::uuid[]))', t);
  end loop;
  create policy "issuers update" on public.batches for update to authenticated
    using (team_id = any ((select private.teams_with_role('admin'))::uuid[]))
    with check (team_id = any ((select private.teams_with_role('admin'))::uuid[]));
end
$$;

grant select, insert, update, delete on public.folders, public.projects, public.designs,
  public.assets, public.recipient_lists, public.recipient_rows, public.recipient_photos,
  public.settings to authenticated;
grant select, insert, delete on public.design_versions, public.team_files, public.batches,
  public.batch_rows, public.batch_photos to authenticated;
grant update (label) on public.design_versions to authenticated;
grant update (status, purged_at) on public.batches to authenticated;
grant select on public.design_locks to authenticated;
