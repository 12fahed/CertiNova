-- An account owns at most 3 teams, its team of one included. Membership is unlimited.
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(11);

create function tests.owned(who text) returns int language sql as $$
  select count(*)::int from public.team_members where user_id = tests.id(who) and role = 'owner'
$$;

select is((select owned_teams from public.team_limits()), 3::bigint, 'team_limits has the cap');
select is(tests.run_as('viewer', 'select * from public.team_limits()'), 'rows 1',
  'signed-in users read the limits');

select is(tests.owned('outsider'), 1, 'the team of one counts');
select is(tests.error_as('outsider', $$select public.create_team('Two')$$), 'no error', 'a second team');
select is(tests.error_as('outsider', $$select public.create_team('Three')$$), 'no error', 'a third team');
select is(tests.error_as('outsider', $$select public.create_team('Four')$$), 'CN005 team_limit',
  'not a fourth');

-- Ownership cannot get past the cap.
insert into public.team_members (team_id, user_id, role) values (tests.id('team'), tests.id('outsider'), 'admin');
select is(
  tests.error_as('owner', format('select public.transfer_ownership(%L, %L)', tests.id('team'), tests.id('outsider'))),
  'CN005 team_limit', 'ownership is not transferred to an account at the cap');
select is(
  tests.error_as('owner', format(
    $$update public.team_members set role = 'owner' where team_id = %L and user_id = %L$$,
    tests.id('team'), tests.id('outsider'))),
  'CN005 team_limit', 'nor is it given by a role change');
select is(tests.owned('outsider'), 3, 'the account still owns 3');

select is(
  tests.error_as('owner', format('select public.transfer_ownership(%L, %L)', tests.id('team'), tests.id('admin'))),
  'no error', 'an account below the cap can take ownership');

-- Joining stays unlimited.
delete from public.team_members where team_id = tests.id('team') and user_id = tests.id('outsider');
select tests.become('owner');
select token as invite_token from public.create_invite(tests.id('team'), 'editor') \gset
select tests.become('postgres');
select is(tests.error_as('outsider', format('select public.accept_invite(%L)', :'invite_token')),
  'no error', 'an account at the cap still joins teams');

select * from finish();
rollback;
