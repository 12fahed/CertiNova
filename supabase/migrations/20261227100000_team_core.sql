-- Team workspaces (ADR 016): helpers, profiles, teams, members, invites and usage.
-- Errors the app maps use SQLSTATE class CN with a stable snake_case message. See supabase/README.md.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- New objects in public are not reachable through the Data API until a migration grants them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Helpers ------------------------------------------------------------------------------------------

create function private.uuid_v7() returns uuid
language sql volatile set search_path = '' as $$
  select encode(
    set_bit(
      set_bit(
        overlay(
          uuid_send(gen_random_uuid())
          placing substring(int8send(floor(extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
          from 1 for 6
        ),
        52, 1
      ),
      53, 1
    ),
    'hex'
  )::uuid
$$;

create function private.limit_of(name text) returns bigint
language sql immutable set search_path = '' as $$
  select case name
    when 'members' then 10
    when 'storage_bytes' then 200 * 1024 * 1024
    when 'recipient_rows' then 50000
  end
$$;

create function private.role_rank(role text) returns integer
language sql immutable set search_path = '' as $$
  select case role when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end
$$;

create function private.fail(code text, message text, detail text default null) returns void
language plpgsql volatile set search_path = '' as $$
begin
  raise exception using errcode = code, message = message, detail = coalesce(detail, '');
end
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    perform private.fail('CN000', 'not_authenticated');
  end if;
  return uid;
end
$$;

-- Tables -------------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text check (char_length(display_name) <= 100),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default private.uuid_v7(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user on public.team_members (user_id);

create table public.team_invites (
  id uuid primary key default private.uuid_v7(),
  team_id uuid not null references public.teams (id) on delete cascade,
  role text not null check (role in ('admin', 'editor', 'viewer')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null
);
create index team_invites_team on public.team_invites (team_id);

-- Token hashes live outside the API schema, so no policy, grant or realtime event can expose them.
create table private.invite_tokens (
  invite_id uuid primary key references public.team_invites (id) on delete cascade,
  token_hash bytea not null unique
);

create table public.team_usage (
  team_id uuid primary key references public.teams (id) on delete cascade,
  storage_bytes bigint not null default 0,
  recipient_rows integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Role checks (SECURITY DEFINER, so policies on team_members do not recurse) ------------------------

create function private.team_role(team uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.team_members m where m.team_id = team and m.user_id = auth.uid()
$$;

create function private.has_role(team uuid, min_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_rank(private.team_role(team)) >= private.role_rank(min_role), false)
$$;

create function private.is_member(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role(team, 'viewer')
$$;

-- For policies: `team_id = any ((select private.teams_with_role('editor'))::uuid[])` runs once per query.
create function private.teams_with_role(min_role text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.team_id), '{}')
  from public.team_members m
  where m.user_id = auth.uid() and private.role_rank(m.role) >= private.role_rank(min_role)
$$;

create function private.teammate_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct other.user_id), '{}')
  from public.team_members mine
  join public.team_members other on other.team_id = mine.team_id
  where mine.user_id = auth.uid()
$$;

-- Members plus pending invites.
create function private.seats_used(team uuid, except_invite uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.team_members m where m.team_id = team)
    + (select count(*) from public.team_invites i
       where i.team_id = team and i.revoked_at is null and i.accepted_at is null
         and i.expires_at > now() and i.id is distinct from except_invite)
$$;

-- Generic triggers ---------------------------------------------------------------------------------

create function private.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end
$$;

create function private.keep_team_id() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.team_id is distinct from old.team_id then
    perform private.fail('CN011', 'forbidden', 'team_id cannot change');
  end if;
  return new;
end
$$;

create trigger stamp before insert or update on public.profiles
  for each row execute function private.stamp();
create trigger stamp before insert or update on public.teams
  for each row execute function private.stamp();
create trigger stamp before insert or update on public.team_members
  for each row execute function private.stamp();

create function private.invite_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.expires_at := now() + interval '7 days';
  return new;
end
$$;
create trigger stamp before insert on public.team_invites
  for each row execute function private.invite_stamp();

create function private.create_team_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.team_usage (team_id) values (new.id);
  return null;
end
$$;
create trigger create_usage after insert on public.teams
  for each row execute function private.create_team_usage();

-- Member rules: last owner, and what admins may change ----------------------------------------------

create function private.guard_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  owners integer;
begin
  -- Cascades from a deleted team or account.
  if tg_op = 'DELETE' and (
    not exists (select 1 from public.teams t where t.id = old.team_id)
    or not exists (select 1 from auth.users u where u.id = old.user_id)
  ) then
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.team_id <> old.team_id or new.user_id <> old.user_id then
      perform private.fail('CN011', 'forbidden', 'Only the role of a member can change');
    end if;
    if new.role = old.role then
      return new;
    end if;
  end if;

  -- Serialise changes per team, so two owners cannot demote each other at once.
  perform 1 from public.teams t where t.id = old.team_id for update;

  -- Server code without a user (service role, migrations) skips the role rules. Anyone may leave.
  if actor is not null and not (tg_op = 'DELETE' and old.user_id = actor) then
    actor_role := private.team_role(old.team_id);
    if not coalesce(
      actor_role = 'owner'
      or (
        actor_role = 'admin' and old.role in ('editor', 'viewer')
        and (tg_op = 'DELETE' or new.role in ('editor', 'viewer'))
      ),
      false
    ) then
      perform private.fail('CN011', 'forbidden', 'Only an owner can change owners and admins');
    end if;
  end if;

  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    select count(*) into owners
    from public.team_members m where m.team_id = old.team_id and m.role = 'owner';
    if owners <= 1 then
      perform private.fail('CN010', 'last_owner', 'A team needs at least one owner');
    end if;
  end if;

  return case tg_op when 'DELETE' then old else new end;
end
$$;
create trigger guard before update or delete on public.team_members
  for each row execute function private.guard_member();

-- After an account is deleted: keep an owner, or remove the team when nobody is left.
create function private.after_member_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  heir uuid;
begin
  if not exists (select 1 from public.teams t where t.id = old.team_id) then
    return null;
  end if;
  if not exists (select 1 from public.team_members m where m.team_id = old.team_id) then
    delete from public.teams t where t.id = old.team_id;
    return null;
  end if;
  if not exists (
    select 1 from public.team_members m where m.team_id = old.team_id and m.role = 'owner'
  ) then
    select m.user_id into heir from public.team_members m
    where m.team_id = old.team_id
    order by private.role_rank(m.role) desc, m.created_at
    limit 1;
    update public.team_members m set role = 'owner'
    where m.team_id = old.team_id and m.user_id = heir;
  end if;
  return null;
end
$$;
create trigger after_removed after delete on public.team_members
  for each row execute function private.after_member_removed();

-- New accounts: profile, team of one and owner membership ------------------------------------------

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  display text := left(nullif(btrim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), ''), 100);
  team uuid := private.uuid_v7();
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (new.id, new.email, display, new.raw_user_meta_data ->> 'avatar_url');
  insert into public.teams (id, name, created_by) values (team, coalesce(display, 'My team'), new.id);
  insert into public.team_members (team_id, user_id, role) values (team, new.id, 'owner');
  return new;
end
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set email = new.email where p.id = new.id;
  return new;
end
$$;
create trigger on_auth_user_email after update of email on auth.users
  for each row execute function private.handle_user_email();

-- RPCs ---------------------------------------------------------------------------------------------

create function public.create_team(name text, id uuid default null) returns public.teams
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  team public.teams;
begin
  insert into public.teams (id, name, created_by)
  values (coalesce(create_team.id, private.uuid_v7()), btrim(create_team.name), uid)
  returning * into team;
  insert into public.team_members (team_id, user_id, role) values (team.id, uid, 'owner');
  return team;
end
$$;

create function public.transfer_ownership(team_id uuid, user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  if private.team_role(transfer_ownership.team_id) is distinct from 'owner' then
    perform private.fail('CN011', 'forbidden', 'Only an owner can transfer ownership');
  end if;
  if transfer_ownership.user_id = uid then
    return;
  end if;
  update public.team_members m set role = 'owner'
  where m.team_id = transfer_ownership.team_id and m.user_id = transfer_ownership.user_id;
  if not found then
    perform private.fail('CN012', 'not_found', 'Not a member of this team');
  end if;
  update public.team_members m set role = 'admin'
  where m.team_id = transfer_ownership.team_id and m.user_id = uid;
end
$$;

create function public.create_invite(team_id uuid, role text)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  caller text := private.team_role(create_invite.team_id);
  raw text;
  invite public.team_invites;
begin
  if private.role_rank(caller) < private.role_rank('admin') then
    perform private.fail('CN011', 'forbidden', 'Only owners and admins invite');
  end if;
  if create_invite.role is null or create_invite.role not in ('admin', 'editor', 'viewer') then
    perform private.fail('CN013', 'invalid_role', 'Invites are for admin, editor or viewer');
  end if;
  if create_invite.role = 'admin' and caller <> 'owner' then
    perform private.fail('CN011', 'forbidden', 'Only an owner invites admins');
  end if;

  perform 1 from public.teams t where t.id = create_invite.team_id for update;
  if private.seats_used(create_invite.team_id) >= private.limit_of('members') then
    perform private.fail('CN001', 'member_limit', 'Members and pending invites are at the limit');
  end if;

  raw := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into public.team_invites (team_id, role, created_by, expires_at)
  values (create_invite.team_id, create_invite.role, uid, now())
  returning * into invite;
  insert into private.invite_tokens (invite_id, token_hash)
  values (invite.id, sha256(convert_to(raw, 'UTF8')));

  return query select invite.id, raw, invite.expires_at;
end
$$;

create function public.revoke_invite(invite_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  team uuid;
begin
  perform private.require_user();
  select i.team_id into team from public.team_invites i where i.id = revoke_invite.invite_id;
  if team is null or not private.has_role(team, 'admin') then
    perform private.fail('CN011', 'forbidden', 'Only owners and admins revoke invites');
  end if;
  update public.team_invites i set revoked_at = now()
  where i.id = revoke_invite.invite_id and i.revoked_at is null and i.accepted_at is null;
  return found;
end
$$;

create function private.invite_by_token(token text) returns public.team_invites
language sql stable security definer set search_path = '' as $$
  select i.* from private.invite_tokens t
  join public.team_invites i on i.id = t.invite_id
  where t.token_hash = sha256(convert_to(coalesce(token, ''), 'UTF8'))
$$;

-- What the accept page shows before the user joins.
create function public.invite_preview(token text)
returns table (team_id uuid, team_name text, role text, expires_at timestamptz, status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  invite public.team_invites := private.invite_by_token(invite_preview.token);
begin
  perform private.require_user();
  if invite.id is null then
    perform private.fail('CN020', 'invite_not_found');
  end if;
  return query
  select invite.team_id, t.name, invite.role, invite.expires_at,
    case
      when invite.revoked_at is not null then 'revoked'
      when invite.accepted_at is not null then 'used'
      when invite.expires_at <= now() then 'expired'
      else 'pending'
    end
  from public.teams t where t.id = invite.team_id;
end
$$;

create function public.accept_invite(token text) returns table (team_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  invite public.team_invites := private.invite_by_token(accept_invite.token);
begin
  if invite.id is null then
    perform private.fail('CN020', 'invite_not_found');
  end if;
  -- Lock the team first, then re-read the invite: two people cannot use one link at once.
  perform 1 from public.teams t where t.id = invite.team_id for update;
  select * into invite from public.team_invites i where i.id = invite.id for update;

  if invite.revoked_at is not null then
    perform private.fail('CN022', 'invite_revoked');
  end if;
  if invite.accepted_at is not null then
    perform private.fail('CN023', 'invite_used');
  end if;
  if invite.expires_at <= now() then
    perform private.fail('CN021', 'invite_expired');
  end if;
  if exists (
    select 1 from public.team_members m where m.team_id = invite.team_id and m.user_id = uid
  ) then
    perform private.fail('CN024', 'already_member');
  end if;
  if private.seats_used(invite.team_id, invite.id) >= private.limit_of('members') then
    perform private.fail('CN001', 'member_limit', 'The team is full');
  end if;

  insert into public.team_members (team_id, user_id, role) values (invite.team_id, uid, invite.role);
  update public.team_invites i set accepted_at = now(), accepted_by = uid where i.id = invite.id;
  return query select invite.team_id, invite.role;
end
$$;

-- Row-level security -------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.team_usage enable row level security;
alter table private.invite_tokens enable row level security;

create policy "see own and teammates' profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id = any ((select private.teammate_ids())::uuid[]));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see the team" on public.teams for select to authenticated
  using (id = any ((select private.teams_with_role('viewer'))::uuid[]));
create policy "admins rename the team" on public.teams for update to authenticated
  using (id = any ((select private.teams_with_role('admin'))::uuid[]))
  with check (id = any ((select private.teams_with_role('admin'))::uuid[]));
create policy "owners delete the team" on public.teams for delete to authenticated
  using (id = any ((select private.teams_with_role('owner'))::uuid[]));

create policy "members see members" on public.team_members for select to authenticated
  using (team_id = any ((select private.teams_with_role('viewer'))::uuid[]));
create policy "admins change roles" on public.team_members for update to authenticated
  using (team_id = any ((select private.teams_with_role('admin'))::uuid[]))
  with check (team_id = any ((select private.teams_with_role('admin'))::uuid[]));
create policy "admins remove members, anyone leaves" on public.team_members for delete to authenticated
  using (
    user_id = (select auth.uid()) or team_id = any ((select private.teams_with_role('admin'))::uuid[])
  );

create policy "members see invites" on public.team_invites for select to authenticated
  using (team_id = any ((select private.teams_with_role('viewer'))::uuid[]));

create policy "members see usage" on public.team_usage for select to authenticated
  using (team_id = any ((select private.teams_with_role('viewer'))::uuid[]));

-- Grants -------------------------------------------------------------------------------------------

revoke all on public.profiles, public.teams, public.team_members, public.team_invites,
  public.team_usage from anon, authenticated;
revoke all on private.invite_tokens from public, anon, authenticated;

grant select, update (display_name, avatar_url) on public.profiles to authenticated;
grant select, update (name), delete on public.teams to authenticated;
grant select, update (role), delete on public.team_members to authenticated;
grant select on public.team_invites, public.team_usage to authenticated;
