-- Exposure rules, the team-of-one trigger, profiles, realtime and keep_alive.
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(33);

-- Exposure -----------------------------------------------------------------------------------------

select is_empty(
  $$select c.relname from pg_class c
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and c.relkind = 'r' and not c.relrowsecurity$$,
  'every table has RLS'
);

select is_empty(
  $$select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid)$$,
  'every public table has a policy'
);

select is_empty(
  $$select table_name from information_schema.role_table_grants
    where grantee = 'anon' and table_schema in ('public', 'private')$$,
  'anon has no table grants'
);

select is_empty(
  $$select p.oid::regprocedure from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef
      and not coalesce('search_path=""' = any (p.proconfig), false)$$,
  'every SECURITY DEFINER function pins search_path'
);

select is_empty(
  $$select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname not in ('keep_alive', 'directory_reconcile')
      and has_function_privilege('anon', p.oid, 'execute')$$,
  'anon executes only keep_alive and the token-gated directory_reconcile'
);

select is(tests.run_as('owner', 'select * from private.invite_tokens'), '42501',
  'invite token hashes are out of reach');
select is(tests.run_as('owner', 'select private.seats_used(tests.id(''team''))'), '42501',
  'internal helpers are not callable');

select is(tests.run_as('anon', 'select public.keep_alive()'), 'rows 1', 'keep_alive works as anon');
select is(tests.run_as('anon', 'select public.team_limits()'), '42501', 'anon cannot call RPCs');
select is(
  (select row(members, storage_bytes, recipient_rows)::text from public.team_limits()),
  '(10,209715200,50000)',
  'team limits'
);

select is(substr(private.uuid_v7()::text, 15, 1), '7', 'server IDs are UUIDv7');

select set_eq(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime'$$,
  array['teams', 'team_members', 'team_invites', 'team_usage', 'folders', 'projects', 'designs',
    'design_versions', 'design_locks', 'assets', 'recipient_lists', 'recipient_photos', 'batches',
    'settings'],
  'realtime publishes the team tables'
);

-- Team of one --------------------------------------------------------------------------------------

select tests.create_user('0190f000-0000-7000-8000-0000000000c1', 'grace@example.test', 'Grace Hopper');
select tests.create_user('0190f000-0000-7000-8000-0000000000c2', 'nameless@example.test');

select is(
  (select row(email, display_name)::text from public.profiles
   where id = '0190f000-0000-7000-8000-0000000000c1'),
  '(grace@example.test,"Grace Hopper")',
  'sign-up creates a profile'
);
select is(
  (select name from public.teams where id = tests.own_team('0190f000-0000-7000-8000-0000000000c1')),
  'Grace Hopper',
  'the team of one is named after the user'
);
select is(
  (select name from public.teams where id = tests.own_team('0190f000-0000-7000-8000-0000000000c2')),
  'My team',
  'without a name the team is "My team"'
);
select is(
  (select role from public.team_members
   where team_id = tests.own_team('0190f000-0000-7000-8000-0000000000c1')
     and user_id = '0190f000-0000-7000-8000-0000000000c1'),
  'owner',
  'the user owns the team of one'
);
select is(
  (select count(*)::int from public.team_members
   where team_id = tests.own_team('0190f000-0000-7000-8000-0000000000c1')),
  1,
  'the team of one has one member'
);
select ok(
  exists (select 1 from public.team_usage
    where team_id = tests.own_team('0190f000-0000-7000-8000-0000000000c1')),
  'every team has a usage row'
);

update auth.users set email = 'grace@navy.test' where id = '0190f000-0000-7000-8000-0000000000c1';
select is(
  (select email from public.profiles where id = '0190f000-0000-7000-8000-0000000000c1'),
  'grace@navy.test',
  'profile email follows the account'
);

-- Profiles -----------------------------------------------------------------------------------------

select is(tests.run_as('owner', $$select 1 from public.profiles$$), 'rows 4',
  'members see their teammates and themselves');
select is(tests.run_as('outsider', $$select 1 from public.profiles$$), 'rows 1',
  'an outsider sees only their own profile');
select is(
  tests.run_as('outsider', format('select 1 from public.profiles where id = %L', tests.id('owner'))),
  'rows 0',
  'an outsider cannot see team profiles'
);
select is(tests.run_as('anon', $$select 1 from public.profiles$$), '42501', 'anon cannot read profiles');
select is(
  tests.run_as('viewer', format(
    'update public.profiles set display_name = %L where id = %L', 'Vee', tests.id('viewer'))),
  'rows 1',
  'users rename themselves'
);
select is(
  tests.run_as('owner', format(
    'update public.profiles set display_name = %L where id = %L', 'X', tests.id('viewer'))),
  'rows 0',
  'users cannot rename others'
);
select is(
  tests.run_as('viewer', format(
    'update public.profiles set email = %L where id = %L', 'x@x.test', tests.id('viewer'))),
  '42501',
  'the profile email is read-only'
);
select is(
  tests.run_as('viewer', format('insert into public.profiles (id) values (%L)', gen_random_uuid())),
  '42501',
  'profiles are not inserted by clients'
);
select is(
  tests.run_as('viewer', format('delete from public.profiles where id = %L', tests.id('viewer'))),
  '42501',
  'profiles are not deleted by clients'
);

-- Server-set timestamps and fixed team_id ----------------------------------------------------------

select tests.run_as('editor', format(
  $$insert into public.folders (id, team_id, name, created_at, updated_at)
    values ('0190f000-0000-7000-8000-0000000000d1', %L, 'F', '2000-01-01', '2000-01-01')$$,
  tests.id('team')));
select is(
  (select created_at = now() and updated_at = now() from public.folders
   where id = '0190f000-0000-7000-8000-0000000000d1'),
  true,
  'insert timestamps come from the server'
);
select is(
  tests.run_as('editor', $$update public.folders set created_at = '2000-01-01', name = 'G'
    where id = '0190f000-0000-7000-8000-0000000000d1'$$),
  'rows 1',
  'editors update folders'
);
select is(
  (select created_at from public.folders where id = '0190f000-0000-7000-8000-0000000000d1'),
  now(),
  'created_at cannot be changed'
);
select is(
  tests.run_as('owner', format(
    $$update public.folders set team_id = %L where id = '0190f000-0000-7000-8000-0000000000d1'$$,
    tests.own_team(tests.id('owner')))),
  'CN011',
  'team_id cannot change'
);
select is(
  tests.run_as('owner', format(
    $$insert into public.projects (team_id, folder_id, name)
      values (%L, '0190f000-0000-7000-8000-0000000000d1', 'P')$$,
    tests.own_team(tests.id('owner')))),
  '23503',
  'a child cannot point at a parent in another team'
);

select * from finish();
rollback;
