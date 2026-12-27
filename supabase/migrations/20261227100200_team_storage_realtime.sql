-- Team files in Storage, realtime and keep-alive.

insert into storage.buckets (id, name, public, file_size_limit)
values ('team-files', 'team-files', false, 52428800)
on conflict (id) do nothing;

-- Object names are `<team_id>/<sha256>`. Anything else belongs to no team.
create function private.file_team(name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}$'
    then split_part(name, '/', 1)::uuid end
$$;

create function private.file_declared_size(name text) returns bigint
language sql stable security definer set search_path = '' as $$
  select f.size from public.team_files f
  where f.team_id = private.file_team(name) and f.sha256 = split_part(name, '/', 2)
$$;

create policy "team members read team files" on storage.objects for select to authenticated
  using (bucket_id = 'team-files' and private.is_member(private.file_team(name)));

-- A file row (public.team_files) must exist first: it counts the bytes towards the team's limit.
create policy "team editors upload declared files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'team-files'
    and private.has_role(private.file_team(name), 'editor')
    and private.file_declared_size(name) is not null
  );

-- Editors delete objects whose file row is gone. Owners delete any, to clean up before deleting a team.
create policy "team editors delete unused files" on storage.objects for delete to authenticated
  using (
    bucket_id = 'team-files'
    and (
      private.has_role(private.file_team(name), 'owner')
      or (
        private.has_role(private.file_team(name), 'editor')
        and private.file_declared_size(name) is null
      )
    )
  );

-- Stored bytes may not exceed the declared size. No update policy: objects never change.
create function private.check_file_size() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  declared bigint;
begin
  if new.bucket_id <> 'team-files' or new.metadata is null or not (new.metadata ? 'size') then
    return new;
  end if;
  declared := private.file_declared_size(new.name);
  -- Undeclared names are left to the insert policy.
  if (new.metadata ->> 'size')::bigint > declared then
    perform private.fail('CN004', 'file_size_mismatch', 'The file is larger than declared');
  end if;
  return new;
end
$$;
create trigger team_files_size before insert or update on storage.objects
  for each row execute function private.check_file_size();

-- Realtime. RLS decides who receives each change. Row tables are left out: the list or batch row
-- changes with them.
alter publication supabase_realtime add table
  public.teams, public.team_members, public.team_invites, public.team_usage, public.folders,
  public.projects, public.designs, public.design_versions, public.design_locks, public.assets,
  public.recipient_lists, public.recipient_photos, public.batches, public.settings;

-- Limits, for the app to show.
create function public.team_limits()
returns table (members bigint, storage_bytes bigint, recipient_rows bigint)
language sql immutable set search_path = '' as $$
  select private.limit_of('members'), private.limit_of('storage_bytes'),
    private.limit_of('recipient_rows')
$$;

-- Called daily by .github/workflows/keep-alive.yml so the free project is not paused.
create function public.keep_alive() returns timestamptz
language sql stable set search_path = '' as $$
  select now()
$$;
