-- Team storage counts what is stored (threat model F3). Editors may delete a `team_files` row,
-- directly or through an RPC that frees unused files, and the app then removes the object: the
-- database cannot. A client that skips that step used to leave an object the limit no longer
-- counted. Now usage is every object under `<team_id>/` plus files declared but not yet
-- uploaded, so a leftover object counts until it is removed. orphan_files() lists leftovers for
-- editors to remove.

-- Each object at its stored size, each declared file without an object at its declared size.
-- A file counts once. The range on `name` uses the bucket and name index.
create function private.team_stored_bytes(team uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(coalesce(o.size, f.size, 0)), 0)::bigint
  from (
    select split_part(x.name, '/', 2) as sha256, (x.metadata ->> 'size')::bigint as size
    from storage.objects x
    where x.bucket_id = 'team-files'
      and x.name collate "C" >= team::text || '/'
      and x.name collate "C" < team::text || '0'
  ) o
  full join (
    select t.sha256, t.size from public.team_files t where t.team_id = team
  ) f on f.sha256 = o.sha256
$$;

-- Declaring a file checks the limit; deleting a row only recounts, as its object may remain.
create or replace function private.count_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  team uuid := case tg_op when 'INSERT' then new.team_id else old.team_id end;
  used bigint;
begin
  -- Serialises declarations per team. No row: the team is being deleted.
  perform 1 from public.team_usage u where u.team_id = team for update;
  if not found then
    return null;
  end if;
  used := private.team_stored_bytes(team);
  update public.team_usage u set storage_bytes = used, updated_at = now() where u.team_id = team;
  if tg_op = 'INSERT' and used > private.limit_of('storage_bytes') then
    perform private.fail('CN002', 'storage_limit', 'The team''s files would exceed 200 MB');
  end if;
  return null;
end
$$;

-- Uploads and removals change what is stored. One recount per team and statement: the app
-- removes up to 500 objects at once.
create function private.recount_object_teams() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  team uuid;
begin
  for team in
    select distinct private.file_team(c.name) from changed c
    where c.bucket_id = 'team-files' and private.file_team(c.name) is not null
  loop
    update public.team_usage u
    set storage_bytes = private.team_stored_bytes(team), updated_at = now()
    where u.team_id = team;
  end loop;
  return null;
end
$$;
create trigger team_files_usage_insert after insert on storage.objects
  referencing new table as changed
  for each statement execute function private.recount_object_teams();
create trigger team_files_usage_update after update on storage.objects
  referencing new table as changed
  for each statement execute function private.recount_object_teams();
create trigger team_files_usage_delete after delete on storage.objects
  referencing old table as changed
  for each statement execute function private.recount_object_teams();

-- Objects with no file row, left when removing them failed or was skipped. The delete policy
-- lets editors remove undeclared objects. At most 1000 per call.
create function public.orphan_files(team_id uuid) returns setof text
language plpgsql stable set search_path = '' as $$
begin
  perform private.require_role(orphan_files.team_id, 'editor');
  return query
    select split_part(o.name, '/', 2) from storage.objects o
    where o.bucket_id = 'team-files'
      and o.name collate "C" >= orphan_files.team_id::text || '/'
      and o.name collate "C" < orphan_files.team_id::text || '0'
      and private.file_team(o.name) = orphan_files.team_id
      and not exists (
        select 1 from public.team_files f
        where f.team_id = orphan_files.team_id and f.sha256 = split_part(o.name, '/', 2)
      )
    order by 1
    limit 1000;
end
$$;

update public.team_usage u set storage_bytes = private.team_stored_bytes(u.team_id);

revoke execute on function private.team_stored_bytes(uuid), private.recount_object_teams()
  from public, anon, authenticated;
revoke execute on function public.orphan_files(uuid) from public, anon;
grant execute on function public.orphan_files(uuid) to authenticated;
