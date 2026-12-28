-- Deleted team IDs are never used again (threat model F1). Team IDs are public in the directory,
-- which keeps a team's keys, verified domains and published designs under its ID. If the ID could
-- be created again, the new team would inherit all of them.

-- Only the ID and when it went. Not exposed: no grants, and RLS with no policies.
create table private.deleted_teams (
  id uuid primary key,
  deleted_at timestamptz not null default now()
);
alter table private.deleted_teams enable row level security;
revoke all on private.deleted_teams from public, anon, authenticated;

create function private.remember_deleted_team() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.deleted_teams (id) values (old.id) on conflict (id) do nothing;
  return null;
end
$$;
create trigger remember_deleted after delete on public.teams
  for each row execute function private.remember_deleted_team();

-- Covers create_team and any other insert, the service role's included.
create function private.refuse_deleted_team_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.deleted_teams d where d.id = new.id) then
    perform private.fail('CN045', 'team_id_used', 'This team ID belonged to a deleted team');
  end if;
  return new;
end
$$;
create trigger refuse_deleted_id before insert on public.teams
  for each row execute function private.refuse_deleted_team_id();

revoke execute on function private.remember_deleted_team(), private.refuse_deleted_team_id()
  from public, anon, authenticated;
