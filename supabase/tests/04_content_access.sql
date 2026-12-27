-- Select, insert, update and delete on every team table, for four roles, an outsider and anon.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();

select plan(330);

-- Editors write the work.
select * from tests.crud('folders', 'editor', 'editor', 'editor',
  $$insert into public.folders (id, team_id, name) values ('%1$s', '%2$s', 'F')$$,
  $$update public.folders set name = 'G' where id = '%1$s'$$,
  $$delete from public.folders where id = '%1$s'$$);

select * from tests.crud('projects', 'editor', 'editor', 'editor',
  $$insert into public.projects (id, team_id, name) values ('%1$s', '%2$s', 'P')$$,
  $$update public.projects set name = 'Q' where id = '%1$s'$$,
  $$delete from public.projects where id = '%1$s'$$);

select * from tests.crud('designs', 'editor', 'editor', 'editor',
  $$insert into public.designs (id, team_id, project_id, name, document)
    values ('%1$s', '%2$s', tests.id('project'), 'D', '{}')$$,
  $$update public.designs set name = 'E' where id = '%1$s'$$,
  $$delete from public.designs where id = '%1$s'$$);

select * from tests.crud('design_versions', 'editor', 'editor', 'editor',
  $$insert into public.design_versions (id, team_id, design_id, number, reason, document)
    values ('%1$s', '%2$s', tests.id('design'), 0, 'manual', '{}')$$,
  $$update public.design_versions set label = 'L' where id = '%1$s'$$,
  $$delete from public.design_versions where id = '%1$s'$$);

-- File rows never change: there is no update grant.
select * from tests.crud('team_files', 'editor', null, 'editor',
  $$insert into public.team_files (team_id, sha256, size, mime)
    values ('%2$s', tests.sha('%1$s'), 10, 'text/plain')$$,
  $$update public.team_files set mime = 'image/png' where sha256 = tests.sha('%1$s')$$,
  $$delete from public.team_files where sha256 = tests.sha('%1$s')$$);

select * from tests.crud('assets', 'editor', 'editor', 'editor',
  $$insert into public.assets (id, team_id, kind, name, mime, size, sha256)
    values ('%1$s', '%2$s', 'image', 'A', 'image/png', 100, tests.sha('file'))$$,
  $$update public.assets set name = 'B' where id = '%1$s'$$,
  $$delete from public.assets where id = '%1$s'$$);

select * from tests.crud('recipient_lists', 'editor', 'editor', 'editor',
  $$insert into public.recipient_lists (id, team_id, project_id, name, columns)
    values ('%1$s', '%2$s', tests.id('project'), 'L', '[]')$$,
  $$update public.recipient_lists set name = 'M' where id = '%1$s'$$,
  $$delete from public.recipient_lists where id = '%1$s'$$);

select * from tests.crud('recipient_rows', 'editor', 'editor', 'editor',
  $$insert into public.recipient_rows (id, team_id, list_id, position, "values")
    values ('%1$s', '%2$s', tests.id('list'), 1, '{}')$$,
  $$update public.recipient_rows set "values" = '{"Name": "B"}' where id = '%1$s'$$,
  $$delete from public.recipient_rows where id = '%1$s'$$);

select * from tests.crud('recipient_photos', 'editor', 'editor', 'editor',
  $$insert into public.recipient_photos
      (id, team_id, list_id, file_key, file_name, mime, size, width, height, sha256)
    values ('%1$s', '%2$s', tests.id('list'), '%1$s', 'p.png', 'image/png', 100, 1, 1,
      tests.sha('file'))$$,
  $$update public.recipient_photos set file_name = 'q.png' where id = '%1$s'$$,
  $$delete from public.recipient_photos where id = '%1$s'$$);

select * from tests.crud('settings', 'editor', 'editor', 'editor',
  $$insert into public.settings (team_id, key, value) values ('%2$s', '%1$s', '1')$$,
  $$update public.settings set value = '2' where key = '%1$s'$$,
  $$delete from public.settings where key = '%1$s'$$);

-- Owners and admins issue. Rows and photos of a batch never change.
select * from tests.crud('batches', 'admin', 'admin', 'admin',
  $$insert into public.batches (id, team_id, project_id, kind, status)
    values ('%1$s', '%2$s', tests.id('project'), 'plain', 'issuing')$$,
  $$update public.batches set status = 'issued' where id = '%1$s'$$,
  $$delete from public.batches where id = '%1$s'$$);

select * from tests.crud('batch_rows', 'admin', null, 'admin',
  $$insert into public.batch_rows (id, team_id, batch_id, position, "values")
    values ('%1$s', '%2$s', tests.id('batch'), 1, '{}')$$,
  $$update public.batch_rows set position = 2 where id = '%1$s'$$,
  $$delete from public.batch_rows where id = '%1$s'$$);

select * from tests.crud('batch_photos', 'admin', null, 'admin',
  $$insert into public.batch_photos
      (team_id, batch_id, file_key, file_name, mime, size, width, height, sha256)
    values ('%2$s', tests.id('batch'), '%1$s', 'p.png', 'image/png', 100, 1, 1, tests.sha('file'))$$,
  $$update public.batch_photos set file_name = 'q.png' where file_key = '%1$s'$$,
  $$delete from public.batch_photos where file_key = '%1$s'$$);

-- Read-only to clients: written by triggers and RPCs.
select * from tests.crud('team_usage', null, null, null, null, null, null);
select * from tests.crud('design_locks', null, null, null, null, null, null);
select * from tests.crud('team_invites', null, null, null, null, null, null);

select * from finish();
rollback;
