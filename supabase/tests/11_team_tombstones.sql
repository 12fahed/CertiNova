-- A deleted team's ID can never be created again (threat model F1).
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(11);

select '0190f000-0000-7000-8000-0000000000c1' as reused \gset
select tests.own_team(tests.id('newcomer')) as newcomer_solo \gset

select is(tests.error_as('outsider', format('select public.create_team(%L, %L)', 'First', :'reused')),
  'no error', 'a fresh ID is accepted');
select is(tests.run_as('outsider', format('delete from public.teams where id = %L', :'reused')),
  'rows 1', 'the owner deletes the team');
select ok(exists (select 1 from private.deleted_teams where id = :'reused'), 'its ID is remembered');

select is(tests.error_as('outsider', format('select public.create_team(%L, %L)', 'Again', :'reused')),
  'CN045 team_id_used', 'the same owner cannot create the ID again');
select is(tests.error_as('owner', format('select public.create_team(%L, %L)', 'Taken', :'reused')),
  'CN045 team_id_used', 'nor can anyone else');
select is(
  tests.error_as('postgres', format(
    'insert into public.teams (id, name, created_by) values (%L, %L, %L)',
    :'reused', 'Direct', tests.id('outsider'))),
  'CN045 team_id_used', 'nor server code inserting the row directly');
select is(tests.error_as('outsider', $$select public.create_team('Server ID')$$), 'no error',
  'a new team without an ID still works');

select matches(tests.error_as('outsider', 'select * from private.deleted_teams'), '^42501',
  'signed-in users cannot read deleted team IDs');
select matches(tests.error_as('anon', 'select * from private.deleted_teams'), '^42501',
  'nor can anon');

-- Account deletion takes the team of one with it, and its ID with it.
select is(tests.error_as('newcomer', 'select public.delete_my_account()'), 'no error',
  'the newcomer deletes their account');
select ok(exists (select 1 from private.deleted_teams where id = :'newcomer_solo'),
  'their team of one is remembered as deleted');

select * from finish();
rollback;
