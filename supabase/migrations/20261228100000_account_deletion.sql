-- Account deletion. Refused while the account is the only owner of a team that has other members:
-- they make someone else owner, or delete the team, first. Teams where the account is the only
-- member are deleted with it. Storage objects cannot be removed from SQL, so the app removes the
-- files of those teams before it calls delete_my_account() (see supabase/README.md).

-- What deleting the account does to each of its teams:
--   'delete': nobody else is in it, so it goes with the account.
--   'blocks': the account is its only owner and others are in it.
--   'leave':  the account leaves; the team stays with its other owners.
create function private.account_teams(uid uuid)
returns table (team_id uuid, team_name text, outcome text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name,
    case
      when not exists (
        select 1 from public.team_members o where o.team_id = t.id and o.user_id <> uid
      ) then 'delete'
      when m.role = 'owner' and not exists (
        select 1 from public.team_members o
        where o.team_id = t.id and o.user_id <> uid and o.role = 'owner'
      ) then 'blocks'
      else 'leave'
    end
  from public.team_members m
  join public.teams t on t.id = m.team_id
  where m.user_id = uid
  order by t.created_at, t.id
$$;

create function public.account_deletion_check()
returns table (team_id uuid, team_name text, outcome text)
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  return query select a.team_id, a.team_name, a.outcome from private.account_teams(uid) a;
end
$$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  blocking jsonb;
begin
  -- Lock the account's teams, so no role change or new member slips in between check and delete.
  perform 1 from public.teams t
  where t.id in (select m.team_id from public.team_members m where m.user_id = uid)
  order by t.id
  for update;

  select jsonb_agg(jsonb_build_object('id', a.team_id, 'name', a.team_name)) into blocking
  from private.account_teams(uid) a where a.outcome = 'blocks';
  if blocking is not null then
    perform private.fail('CN044', 'owns_shared_teams', blocking::text);
  end if;

  -- Links the account handed out stop working with it.
  update public.team_invites i set revoked_at = now()
  where i.created_by = uid and i.revoked_at is null and i.accepted_at is null;

  delete from public.teams t
  where t.id in (select a.team_id from private.account_teams(uid) a where a.outcome = 'delete');

  -- Cascades to the profile, memberships, design locks, sessions and identities.
  delete from auth.users u where u.id = uid;
end
$$;

revoke execute on function private.account_teams(uuid) from public, anon, authenticated;
grant execute on function private.account_teams(uuid) to service_role;
revoke execute on function public.account_deletion_check(), public.delete_my_account()
  from public, anon, authenticated;
grant execute on function public.account_deletion_check(), public.delete_my_account()
  to authenticated;
