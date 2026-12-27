-- storage.objects in the team-files bucket: read by members, written by editors, sized as declared.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();

select plan(22);

-- Storage blocks direct deletes unless this is set; the API sets it the same way.
select set_config('storage.allow_delete_query', 'true', true);

create function tests.object(seed text) returns text language sql as $$
  select tests.id('team') || '/' || tests.sha(seed)
$$;
create function tests.upload(who text, name text, size bigint default 100) returns text language sql as $$
  select tests.error_as(who, format(
    'insert into storage.objects (bucket_id, name, owner, metadata) values (%L, %L, %L, %L)',
    'team-files', name, tests.id(who), jsonb_build_object('size', size)))
$$;

select ok(exists (select 1 from storage.buckets where id = 'team-files' and not public), 'the bucket is private');

select matches(tests.upload('editor', tests.object('undeclared')), '^42501', 'a file row must come first');
select matches(tests.upload('viewer', tests.object('file')), '^42501', 'viewers cannot upload');
select matches(tests.upload('outsider', tests.object('file')), '^42501', 'outsiders cannot upload');
select matches(tests.upload('anon', tests.object('file')), '^42501', 'anon cannot upload');
select matches(tests.upload('editor', tests.id('team') || '/notes.txt'), '^42501', 'names must be <team>/<sha256>');
select matches(tests.upload('editor', tests.object('file'), 101), '^CN004 file_size_mismatch',
  'more bytes than declared are refused');
select is(tests.upload('editor', tests.object('file')), 'no error', 'editors upload declared files');

select is(tests.run_as('viewer', $$select 1 from storage.objects where bucket_id = 'team-files'$$),
  'rows 1', 'viewers read team files');
select is(tests.run_as('outsider', $$select 1 from storage.objects where bucket_id = 'team-files'$$),
  'rows 0', 'outsiders read nothing');
select is(tests.run_as('anon', $$select 1 from storage.objects where bucket_id = 'team-files'$$),
  'rows 0', 'anon reads nothing');

select is(
  tests.run_as('editor', format($$update storage.objects set metadata = '{"size": 1}' where name = %L$$, tests.object('file'))),
  'rows 0', 'objects never change');

select is(tests.run_as('editor', format('delete from storage.objects where name = %L', tests.object('file'))),
  'rows 0', 'editors cannot delete a file that is still declared');
select is(tests.run_as('viewer', format('delete from storage.objects where name = %L', tests.object('file'))),
  'rows 0', 'viewers cannot delete files');

-- An unused file: its row goes first, then the object.
insert into public.team_files (team_id, sha256, size, mime) values (tests.id('team'), tests.sha('spare'), 100, 'text/plain');
select is(tests.upload('editor', tests.object('spare')), 'no error', 'upload a spare file');
select is(tests.run_as('editor', format('delete from public.team_files where sha256 = %L', tests.sha('spare'))),
  'rows 1', 'editors delete the file row');
select is(tests.run_as('outsider', format('delete from storage.objects where name = %L', tests.object('spare'))),
  'rows 0', 'outsiders cannot delete the object');
select is(tests.run_as('viewer', format('delete from storage.objects where name = %L', tests.object('spare'))),
  'rows 0', 'viewers cannot delete the object');
select is(tests.run_as('editor', format('delete from storage.objects where name = %L', tests.object('spare'))),
  'rows 1', 'editors delete the object once undeclared');

select is(tests.run_as('owner', format('delete from storage.objects where name = %L', tests.object('file'))),
  'rows 1', 'owners delete any team file, e.g. before deleting the team');

-- Other buckets stay closed to clients (ADR 015).
-- The CLI creates these from config.jsonc through the Storage API, so a database-only run lacks them.
insert into storage.buckets (id, name) values ('design-snapshots', 'design-snapshots'), ('backups', 'backups')
on conflict (id) do nothing;
insert into storage.objects (bucket_id, name) values ('design-snapshots', 'x');
select is(tests.run_as('owner', $$select 1 from storage.objects where bucket_id <> 'team-files'$$), 'rows 0',
  'other buckets are not readable');
select matches(tests.error_as('owner', $$insert into storage.objects (bucket_id, name) values ('backups', 'y')$$),
  '^42501', 'other buckets are not writable');

select * from finish();
rollback;
