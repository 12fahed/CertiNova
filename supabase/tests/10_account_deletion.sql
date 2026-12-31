-- delete_my_account(): refused while the only owner of a shared team; teams of one go with it.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();

select plan(24);

create function tests.call(who text, statement text) returns text language sql as $$
  select tests.error_as(who, statement)
$$;
create function tests.detail_as(who text, statement text) returns text
language plpgsql as $$
declare
  result text;
begin
  perform tests.become(who);
  begin
    execute statement;
  exception when others then
    get stacked diagnostics result = pg_exception_detail;
  end;
  perform tests.become('postgres');
  return result;
end
$$;
create function tests.exists_user(who text) returns boolean language sql as $$
  select exists (select 1 from auth.users where id = tests.id(who))
$$;
create function tests.content() returns text language sql as $$
  select concat_ws(',',
    (select count(*) from public.projects where team_id = tests.id('team')),
    (select count(*) from public.designs where team_id = tests.id('team')),
    (select count(*) from public.recipient_rows where team_id = tests.id('team')),
    (select count(*) from public.batches where team_id = tests.id('team')),
    (select count(*) from public.team_files where team_id = tests.id('team')))
$$;

select tests.content() as before_content \gset

-- Who may call it ----------------------------------------------------------------------------------

select matches(tests.call('anon', 'select public.delete_my_account()'), '^42501',
  'anon cannot call it');
select matches(tests.call('anon', 'select * from public.account_deletion_check()'), '^42501',
  'nor check it');
select matches(tests.call('postgres', 'select public.delete_my_account()'), '^CN000',
  'server code without a user is refused');
select is(
  (select count(*)::int from pg_proc p where p.proname = 'delete_my_account' and p.pronargs > 0),
  0, 'it takes no user to delete: only the caller''s own account');

-- The only owner of a team with members ------------------------------------------------------------

select tests.become('owner');
select is(
  (select string_agg(outcome, ',' order by outcome) from public.account_deletion_check()),
  'blocks,delete', 'the check names the shared team and the team of one');
select tests.become('postgres');

select is(tests.call('owner', 'select public.delete_my_account()'),
  'CN044 owns_shared_teams', 'refused while the only owner of a shared team');
select is(tests.detail_as('owner', 'select public.delete_my_account()')::jsonb,
  jsonb_build_array(jsonb_build_object('id', tests.id('team'), 'name', 'Team')),
  'the detail lists the teams to hand over');
select ok(tests.exists_user('owner'), 'the account is still there');
select is(tests.content(), :'before_content', 'and so is the team''s content');

-- After handing the team over ----------------------------------------------------------------------

select is(
  tests.call('owner', format('select public.transfer_ownership(%L, %L)', tests.id('team'), tests.id('admin'))),
  'no error', 'the owner makes the admin owner');
select tests.become('owner');
select is(
  (select string_agg(outcome, ',' order by outcome) from public.account_deletion_check()),
  'delete,leave', 'now the account only leaves the shared team');
select tests.become('postgres');

select tests.own_team(tests.id('owner')) as owner_solo \gset
select is(tests.call('owner', 'select public.delete_my_account()'), 'no error', 'the account is deleted');
select ok(not tests.exists_user('owner'), 'the auth user is gone');
select ok(not exists (select 1 from public.profiles where id = tests.id('owner')), 'so is its profile');
select ok(not exists (select 1 from public.teams where id = :'owner_solo'), 'its team of one is deleted');
select ok(not exists (select 1 from public.team_members where user_id = tests.id('owner')),
  'its memberships are gone');
select is(
  (select role from public.team_members where team_id = tests.id('team') and user_id = tests.id('admin')),
  'owner', 'the shared team keeps its new owner');
select is(tests.content(), :'before_content', 'the shared team''s content is untouched');
select ok(
  not exists (select 1 from public.team_invites where team_id = tests.id('team')
    and created_by is null and revoked_at is null),
  'invites the account made are revoked');

-- Other accounts -----------------------------------------------------------------------------------

select tests.become('editor');
select is(
  (select string_agg(team_name || ':' || outcome, ',' order by outcome) from public.account_deletion_check()),
  'Editor:delete,Team:leave', 'members who are not owners only leave');
select tests.become('postgres');

select tests.own_team(tests.id('outsider')) as outsider_solo \gset
select is(tests.call('viewer', 'select public.delete_my_account()'), 'no error',
  'a member who is not an owner deletes their account');
select ok(not tests.exists_user('viewer') and tests.exists_user('outsider')
  and tests.exists_user('editor'), 'only the caller''s account is deleted');
select ok(exists (select 1 from public.teams where id = :'outsider_solo'),
  'other accounts'' teams of one stay');
select is(
  (select count(*)::int from public.team_members where team_id = tests.id('team')), 2,
  'the shared team keeps its other members');

select * from finish();
rollback;
