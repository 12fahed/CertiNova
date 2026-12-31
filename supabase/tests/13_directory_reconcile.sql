-- directory_reconcile(): only with the Worker's token; reports team state and member IDs (F5).
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(12);

insert into private.directory_reconcile_tokens (token_hash)
values (sha256(convert_to('reconcile-test-token', 'UTF8')));

select '0190f000-0000-7000-8000-0000000000c2' as gone \gset
select '0190f000-0000-7000-8000-0000000000c3' as never \gset
select tests.error_as('outsider', format('select public.create_team(%L, %L)', 'Gone', :'gone'));
select tests.run_as('outsider', format('delete from public.teams where id = %L', :'gone'));

create function tests.reconcile(who text, token text, ids uuid[]) returns text language sql as $$
  select tests.error_as(who, format('select * from public.directory_reconcile(%L, %L)', token, ids))
$$;

select matches(tests.reconcile('anon', 'wrong-token', array[tests.id('team')]), '^42501',
  'a wrong token is refused');
select matches(tests.reconcile('anon', null, array[tests.id('team')]), '^42501',
  'no token is refused');
select matches(tests.reconcile('owner', 'reconcile-test-token', array[tests.id('team')]), '^42501',
  'signed-in users cannot call it, even with the token');
select is(tests.reconcile('anon', 'reconcile-test-token', array[tests.id('team')]), 'no error',
  'anon with the token can');
select matches(
  tests.reconcile('anon', 'reconcile-test-token', array(select gen_random_uuid() from generate_series(1, 101))),
  '^22023', 'at most 100 teams per call');

select tests.become('anon');
create temporary table result on commit drop as
select * from public.directory_reconcile('reconcile-test-token',
  array[tests.id('team'), :'gone'::uuid, :'never'::uuid, tests.id('team'), null]);
select tests.become('postgres');

select is((select count(*)::int from result), 3, 'one row per distinct team');
select is((select state from result where team_id = tests.id('team')), 'active', 'a live team is active');
select is(
  (select member_ids from result where team_id = tests.id('team')),
  (select array_agg(id order by id) from unnest(array[tests.id('owner'), tests.id('admin'),
    tests.id('editor'), tests.id('viewer')]) id),
  'with its members');
select is((select state from result where team_id = :'gone'), 'deleted', 'a deleted team is deleted');
select is((select member_ids from result where team_id = :'gone'), '{}'::uuid[], 'with no members');
select is((select state from result where team_id = :'never'), 'unknown',
  'a team never seen is unknown, not deleted');

select matches(tests.error_as('anon', 'select * from private.directory_reconcile_tokens'), '^42501',
  'the token hashes are not readable');

select * from finish();
rollback;
