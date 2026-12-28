-- Team storage counts stored objects, so deleting file rows cannot get past the limit (F3).
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();

select plan(16);

-- Storage blocks direct deletes unless this is set; the API sets it the same way.
select set_config('storage.allow_delete_query', 'true', true);

create function tests.object(seed text) returns text language sql as $$
  select tests.id('team') || '/' || tests.sha(seed)
$$;
create function tests.usage() returns bigint language sql as $$
  select storage_bytes from public.team_usage where team_id = tests.id('team')
$$;
-- An object as the Storage API stores it, without the policies.
create function tests.store(seed text, size bigint) returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('team-files', tests.object(seed), jsonb_build_object('size', size))
$$;
create function tests.declare(who text, seed text, size bigint) returns text language sql as $$
  select tests.error_as(who, format(
    'insert into public.team_files (team_id, sha256, size, mime) values (%L, %L, %s, %L)',
    tests.id('team'), tests.sha(seed), size, 'image/png'))
$$;

select is(tests.usage(), 100::bigint, 'a declared file counts before its upload');
select tests.store('file', 100);
select is(tests.usage(), 100::bigint, 'and once after it');

select is(tests.declare('editor', 'spare', 1000), 'no error', 'an editor declares a file');
select tests.store('spare', 1000);
select is(tests.usage(), 1100::bigint, 'its object counts');
select is(
  tests.run_as('editor', format('delete from public.team_files where sha256 = %L', tests.sha('spare'))),
  'rows 1', 'the editor deletes the file row');
select is(tests.usage(), 1100::bigint, 'the object left behind still counts');

select tests.become('editor');
select is(array(select public.orphan_files(tests.id('team'))), array[tests.sha('spare')],
  'editors list objects without a row');
select tests.become('postgres');
select matches(tests.error_as('viewer', format('select public.orphan_files(%L)', tests.id('team'))),
  '^CN011', 'viewers cannot');
select matches(tests.error_as('outsider', format('select public.orphan_files(%L)', tests.id('team'))),
  '^CN012', 'outsiders cannot');
select matches(tests.error_as('anon', format('select public.orphan_files(%L)', tests.id('team'))),
  '^42501', 'anon cannot');

select is(tests.run_as('editor', format('delete from storage.objects where name = %L', tests.object('spare'))),
  'rows 1', 'the editor removes the leftover object');
select is(tests.usage(), 100::bigint, 'and the team gets its space back');

-- Leftovers count towards the limit: 200 MiB of them leave no room for one more byte.
select tests.store('orphan' || n, 52428800) from generate_series(1, 4) n;
select is(tests.usage(), 209715300::bigint, 'four 50 MiB leftovers count');
select is(tests.declare('editor', 'one-more', 1), 'CN002 storage_limit',
  'a new file is refused while leftovers fill the team');

delete from storage.objects where name like tests.id('team') || '/%';
select is(tests.usage(), 100::bigint, 'removing the leftovers frees the space');
select is(tests.declare('editor', 'one-more', 1), 'no error', 'and the file fits again');

select * from finish();
rollback;
