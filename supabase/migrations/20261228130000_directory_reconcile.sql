-- The directory Worker's nightly reconcile (threat model F5): for teams in the directory, does
-- each still exist and who are its members. The Worker retires keys of deleted teams and of
-- people who left. It holds no service-role key: it calls this one function as anon with a
-- token whose SHA-256 is stored below. The token can only read team states and member user IDs
-- for team IDs it already knows; it changes nothing.

create table private.directory_reconcile_tokens (
  token_hash bytea primary key check (length(token_hash) = 32),
  created_at timestamptz not null default now()
);
alter table private.directory_reconcile_tokens enable row level security;
revoke all on private.directory_reconcile_tokens from public, anon, authenticated;

-- state: 'active', 'deleted' (remembered in private.deleted_teams) or 'unknown' (never seen
-- here: the Worker must not act on it). At most 100 teams per call.
create function public.directory_reconcile(token text, team_ids uuid[])
returns table (team_id uuid, state text, member_ids uuid[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if token is null or not exists (
    select 1 from private.directory_reconcile_tokens k
    where k.token_hash = sha256(convert_to(token, 'UTF8'))
  ) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if coalesce(cardinality(team_ids), 0) > 100 then
    perform private.invalid('At most 100 teams per call');
  end if;
  return query
    select i.id,
      case when t.id is not null then 'active' when d.id is not null then 'deleted'
        else 'unknown' end,
      coalesce(
        (select array_agg(m.user_id order by m.user_id) from public.team_members m
         where m.team_id = i.id),
        '{}'::uuid[])
    from (select distinct u.id from unnest(team_ids) as u (id) where u.id is not null) i
    left join public.teams t on t.id = i.id
    left join private.deleted_teams d on d.id = i.id
    order by i.id;
end
$$;

revoke execute on function public.directory_reconcile(text, uuid[])
  from public, anon, authenticated;
grant execute on function public.directory_reconcile(text, uuid[]) to anon;
