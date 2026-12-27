-- Team limits, counters, batches, versions and folders.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();

select plan(32);

create function tests.usage() returns text language sql as $$
  select storage_bytes || '/' || recipient_rows from public.team_usage where team_id = tests.id('team')
$$;

-- Storage: 200 MiB of declared files ---------------------------------------------------------------

select is(tests.usage(), '100/1', 'usage counts the fixture file and row');
select is(
  tests.run_as('editor', $$insert into public.team_files (team_id, sha256, size, mime)
    select tests.id('team'), tests.sha('big' || n), 52428800, 'image/png' from generate_series(1, 3) n$$),
  'rows 3', 'files up to the limit');
select is(
  tests.run_as('editor', format($$insert into public.team_files (team_id, sha256, size, mime)
    values (tests.id('team'), tests.sha('big4'), %s, 'image/png')$$, 52428800 - 100)),
  'rows 1', 'exactly 200 MiB is allowed');
select is(tests.usage(), '209715200/1', 'usage is at the limit');
select is(
  tests.error_as('editor', $$insert into public.team_files (team_id, sha256, size, mime)
    values (tests.id('team'), tests.sha('one more'), 1, 'image/png')$$),
  'CN002 storage_limit', 'one more byte is refused');
select is(
  tests.run_as('editor', $$delete from public.team_files where sha256 = tests.sha('big1')$$),
  'rows 1', 'deleting a file');
select is(tests.usage(), '157286400/1', 'frees its bytes');
select is(
  tests.run_as('editor', $$delete from public.team_files where sha256 = tests.sha('file')$$),
  '23503', 'a file in use cannot be deleted');

-- Recipient rows: 50,000 per team ------------------------------------------------------------------

select is(
  tests.run_as('editor', $$insert into public.recipient_rows (team_id, list_id, position, "values")
    select tests.id('team'), tests.id('list'), n, '{}' from generate_series(1, 49999) n$$),
  'rows 49999', 'rows up to the limit');
select is(tests.usage(), '157286400/50000', 'usage counts rows');
select is(
  tests.error_as('editor', $$insert into public.recipient_rows (team_id, list_id, position, "values")
    values (tests.id('team'), tests.id('list'), 0, '{}')$$),
  'CN003 recipient_row_limit', 'row 50,001 is refused');
select is((select row_count from public.recipient_lists where id = tests.id('list')), 50000,
  'the list counts its rows');
select is(
  tests.run_as('editor', $$delete from public.recipient_rows where list_id = tests.id('list') and position > 100$$),
  'rows 49899', 'deleting rows');
select is(tests.usage(), '157286400/101', 'frees them');
select is(
  tests.run_as('editor', $$update public.recipient_lists set row_count = 7, photo_count = 7, name = 'N'
    where id = tests.id('list')$$),
  'rows 1', 'editors update a list');
select is((select row_count || '/' || photo_count from public.recipient_lists where id = tests.id('list')),
  '101/1', 'counts are kept by the server');
select is(
  tests.run_as('editor', $$delete from public.recipient_lists where id = tests.id('list')$$),
  'rows 1', 'deleting the list');
select is(tests.usage(), '157286400/0', 'frees its rows');

-- Batches ------------------------------------------------------------------------------------------

select is(tests.run_as('admin', $$update public.batches set status = 'issued' where id = tests.id('batch')$$),
  'rows 1', 'admin sets the status');
select is((select row_count || '/' || coalesce(recipient_list_id::text, 'none') from public.batches where id = tests.id('batch')),
  '1/none', 'the batch counts rows and loses the deleted list');
select is(
  tests.error_as('admin', $$insert into public.batch_rows (team_id, batch_id, position, "values")
    values (tests.id('team'), tests.id('batch'), 1, '{}')$$),
  'CN040 batch_immutable', 'an issued batch takes no rows');
select is(
  tests.error_as('admin', $$insert into public.batch_photos
    (team_id, batch_id, file_key, file_name, mime, size, width, height, sha256)
    values (tests.id('team'), tests.id('batch'), 'b.png', 'b.png', 'image/png', 100, 1, 1, tests.sha('file'))$$),
  'CN040 batch_immutable', 'an issued batch takes no photos');
select is(tests.run_as('admin', $$update public.batches set kind = 'sample' where id = tests.id('batch')$$),
  '42501', 'other batch fields never change');
select is(
  tests.run_as('admin', $$update public.batches set purged_at = '2000-01-01' where id = tests.id('batch')$$),
  'rows 1', 'admin purges');
select is((select purged_at from public.batches where id = tests.id('batch')), now(),
  'the purge time comes from the server');

-- Projects, versions, folders ----------------------------------------------------------------------

select is(
  tests.error_as('owner', $$delete from public.projects where id = tests.id('project')$$),
  'CN041 project_has_batches', 'a project with batches is not deleted');
select is(
  tests.run_as('owner', $$insert into public.design_versions (team_id, design_id, number, reason, document)
    values (tests.id('team'), tests.id('design'), 99, 'manual', '{}')$$),
  'rows 1', 'saving a version');
select is(
  (select array_agg(number order by number)::text from public.design_versions where design_id = tests.id('design')),
  '{1,2}', 'the server numbers versions');
insert into public.batches (team_id, project_id, design_version_id, kind, status)
values (tests.id('team'), tests.id('project'), tests.id('version'), 'plain', 'issued');
select is(
  tests.error_as('editor', $$delete from public.design_versions where id = tests.id('version')$$),
  'CN042 version_pinned', 'a version a batch uses is kept');
select is(
  tests.run_as('editor', $$update public.design_versions set document = '{}' where id = tests.id('version')$$),
  '42501', 'version documents never change');

select tests.run_as('editor', $$insert into public.folders (id, team_id, parent_id, name)
  values ('0190f000-0000-7000-8000-0000000000f2', tests.id('team'), tests.id('folder'), 'Child')$$);
select is(
  tests.error_as('editor', $$update public.folders set parent_id = '0190f000-0000-7000-8000-0000000000f2'
    where id = tests.id('folder')$$),
  'CN043 folder_cycle', 'a folder cannot move into its own subtree');

select is(
  tests.run_as('owner', $$delete from public.teams where id = tests.id('team')$$),
  'rows 1', 'deleting the team removes batches, pinned versions and all');

select * from finish();
rollback;
