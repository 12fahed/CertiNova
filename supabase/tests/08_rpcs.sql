-- The adapter's RPCs: versions, batches, lists, photos and deletes that free files.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();
delete from public.design_locks;

select plan(57);

create function tests.call(who text, statement text) returns text language sql as $$
  select tests.error_as(who, statement)
$$;
create function tests.versions() returns text language sql as $$
  select string_agg(number || ':' || reason, ',' order by number) from public.design_versions
  where design_id = tests.id('design')
$$;
create function tests.add_file(seed text) returns void language sql as $$
  insert into public.team_files (team_id, sha256, size, mime)
  values (tests.id('team'), tests.sha(seed), 10, 'image/png')
$$;

-- Versions -----------------------------------------------------------------------------------------

select is(tests.call('editor', format('select public.save_design_version(%L, %L)', tests.id('design'), 'First')),
  'no error', 'editors save a version');
select is(tests.versions(), '1:manual,2:manual', 'the server numbers it');
select is((select label from public.design_versions where design_id = tests.id('design') and number = 2),
  'First', 'with its label');
select matches(tests.call('viewer', format('select public.save_design_version(%L)', tests.id('design'))),
  '^CN011 forbidden', 'viewers cannot save versions');
select matches(tests.call('outsider', format('select public.save_design_version(%L)', tests.id('design'))),
  '^CN012 not_found', 'outsiders cannot see the design');
select matches(tests.call('anon', format('select public.save_design_version(%L)', tests.id('design'))),
  '^42501', 'anon cannot call it');

update public.designs set document = '{"v": 2}' where id = tests.id('design');
select is(tests.call('editor', format('select public.restore_design_version(%L)', tests.id('version'))),
  'no error', 'editors restore a version');
select is((select document from public.designs where id = tests.id('design')), '{"v": 1}'::jsonb,
  'the document is the version''s');
select is(tests.versions(), '1:manual,2:manual,3:restore', 'restore snapshots the old document first');
select is((select document from public.design_versions where design_id = tests.id('design') and number = 3),
  '{"v": 2}'::jsonb, 'the snapshot holds the replaced document');

select tests.become('editor');
select public.save_design_version(tests.id('design')) from generate_series(1, 20);
select tests.become('postgres');
select is((select count(*)::int from public.design_versions where design_id = tests.id('design')), 20,
  'a design keeps 20 versions');
select is((select min(number) from public.design_versions where design_id = tests.id('design')), 4,
  'the oldest go first');

select is(
  tests.call('editor', format($$select public.import_design(%L, 'Copy', '{"v": 9}',
    '[{"reason": "manual", "label": "A", "document": {"v": 7}}, {"reason": "issue", "document": {"v": 8}}]',
    '0190f000-0000-7000-8000-0000000000f1')$$, tests.id('project'))),
  'no error', 'editors import a design with versions');
select is(
  (select string_agg(number || ':' || reason || ':' || coalesce(label, '-') || ':' || (document ->> 'v'), ','
    order by number) from public.design_versions where design_id = '0190f000-0000-7000-8000-0000000000f1'),
  '1:manual:A:7,2:issue:-:8', 'versions keep their order, reason and label');

-- Batches ------------------------------------------------------------------------------------------

select is(
  tests.call('admin', format($$select public.create_batch(%L, 'plain', 'issued', %L, %L, null,
    '{"dpi": 300}', '[{"values": {"Name": "Ada"}, "record": "\\x0102"}, {"values": {"Name": "Bo"}}]',
    array[(select id from public.recipient_photos where list_id = %L)],
    '0190f000-0000-7000-8000-0000000000f2')$$,
    tests.id('project'), tests.id('design'), tests.id('list'), tests.id('list'))),
  'no error', 'admins create a batch with rows and photos');
select is(
  (select status || '/' || row_count || '/' || (options ->> 'dpi') from public.batches
   where id = '0190f000-0000-7000-8000-0000000000f2'),
  'issued/2/300', 'an issued batch gets its rows first, then its status');
select is(
  (select string_agg(position || ':' || ("values" ->> 'Name') || ':' || coalesce(encode(record, 'hex'), '-'), ','
    order by position) from public.batch_rows where batch_id = '0190f000-0000-7000-8000-0000000000f2'),
  '0:Ada:0102,1:Bo:-', 'rows keep their order and bytes');
select is((select count(*)::int from public.batch_photos where batch_id = '0190f000-0000-7000-8000-0000000000f2'),
  1, 'the batch keeps the photo');
select is(
  (select design_version_id = (select id from public.design_versions where design_id = tests.id('design')
     order by number desc limit 1) from public.batches where id = '0190f000-0000-7000-8000-0000000000f2'),
  true, 'an unchanged design reuses its newest version');
select is((select count(*)::int from public.design_versions where design_id = tests.id('design')), 20,
  'and adds none');

update public.designs set document = '{"v": 3}' where id = tests.id('design');
select tests.call('admin', format($$select public.create_batch(%L, 'sample', 'draft', %L,
  id => '0190f000-0000-7000-8000-0000000000f3')$$, tests.id('project'), tests.id('design')));
select is(
  (select v.reason || ':' || (v.document ->> 'v') from public.batches b
   join public.design_versions v on v.id = b.design_version_id
   where b.id = '0190f000-0000-7000-8000-0000000000f3'),
  'issue:3', 'a changed design gets an issue snapshot');
select is(
  tests.call('admin', format($$select public.create_batch(%L, 'plain', 'draft', %L)$$,
    tests.id('project'), tests.id('design'))) || '/' ||
  (select count(*) from public.design_versions where design_id = tests.id('design') and reason = 'issue'),
  'no error/1', 'issuing twice from an unchanged design gives one version');

select matches(tests.call('editor', format($$select public.create_batch(%L, 'plain')$$, tests.id('project'))),
  '^CN011 forbidden', 'editors cannot issue');
select matches(tests.call('outsider', format($$select public.create_batch(%L, 'plain')$$, tests.id('project'))),
  '^CN012 not_found', 'outsiders cannot see the project');
insert into public.projects (id, team_id, name) values ('0190f000-0000-7000-8000-0000000000f5', tests.id('team'), 'Other');
insert into public.designs (id, team_id, project_id, name, document)
values ('0190f000-0000-7000-8000-0000000000f6', tests.id('team'), '0190f000-0000-7000-8000-0000000000f5', 'D', '{}');
select matches(
  tests.call('admin', format($$select public.create_batch(%L, 'plain', design_id => %L)$$,
    tests.id('project'), '0190f000-0000-7000-8000-0000000000f6')),
  '^22023 invalid', 'the design must be in the project');
select matches(
  tests.call('admin', format($$select public.create_batch(%L, 'plain', photo_ids => array[%L::uuid])$$,
    tests.id('project'), gen_random_uuid())),
  '^CN012 not_found', 'unknown photos are refused');

select is(
  tests.call('admin', format($$select public.add_batch_rows(%L, '[{"values": {"Name": "Cy"}}]')$$,
    tests.id('batch'))),
  'no error', 'admins add rows while issuing');
select is((select row_count || ':' || max(r.position) from public.batches b
    join public.batch_rows r on r.batch_id = b.id where b.id = tests.id('batch') group by b.row_count),
  '2:1', 'after the rows already there');
select matches(
  tests.call('admin', format($$select public.add_batch_rows(%L, '[{"values": {}}]')$$,
    '0190f000-0000-7000-8000-0000000000f2')),
  '^CN040 batch_immutable', 'not once the batch is issued');

-- Directory key IDs: 16 lower-case hex characters.
select col_type_is('public', 'batches', 'key_id', 'text', 'key_id holds directory key IDs');
select is(
  tests.call('admin', format($$select public.create_batch(%L, 'verifiable', 'draft', key_id => %L,
    id => '0190f000-0000-7000-8000-0000000000f7')$$, tests.id('project'), repeat('ab', 8))),
  'no error', 'admins create a verifiable batch with its key ID');
select is((select key_id from public.batches where id = '0190f000-0000-7000-8000-0000000000f7'),
  repeat('ab', 8), 'the batch keeps the key ID');
select matches(
  tests.call('admin', format($$select public.create_batch(%L, 'verifiable', key_id => %L)$$,
    tests.id('project'), repeat('AB', 8))),
  '^23514', 'key IDs must be 16 lower-case hex characters');

-- Recipient lists ----------------------------------------------------------------------------------

select is(
  tests.call('editor', format($$select public.create_recipient_list(%L, 'New', '["Name"]',
    '{"Name": "name"}', '{"kind": "csv"}', '[{"Name": "A"}, {"Name": "B"}]',
    '0190f000-0000-7000-8000-0000000000f4')$$, tests.id('project'))),
  'no error', 'editors create a list with rows');
select is(
  (select row_count || '/' || (field_map ->> 'Name') || '/' || (source ->> 'kind') from public.recipient_lists
   where id = '0190f000-0000-7000-8000-0000000000f4'),
  '2/name/csv', 'with its counts, field map and source');
select matches(
  tests.call('viewer', format($$select public.create_recipient_list(%L, 'X', '[]')$$, tests.id('project'))),
  '^CN011 forbidden', 'viewers cannot create lists');

select is(
  tests.call('editor', $$select public.append_recipient_rows('0190f000-0000-7000-8000-0000000000f4',
    '[{"Name": "C"}]')$$), 'no error', 'editors append rows');
select is(
  (select string_agg(position || ':' || ("values" ->> 'Name'), ',' order by position) from public.recipient_rows
   where list_id = '0190f000-0000-7000-8000-0000000000f4'),
  '0:A,1:B,2:C', 'appended rows go last');
select is(
  tests.call('editor', $$select public.replace_recipient_rows('0190f000-0000-7000-8000-0000000000f4',
    '[{"Name": "Z"}]')$$), 'no error', 'editors replace rows');
select is(
  (select row_count || ':' || (select string_agg("values" ->> 'Name', ',') from public.recipient_rows
     where list_id = l.id) from public.recipient_lists l where id = '0190f000-0000-7000-8000-0000000000f4'),
  '1:Z', 'replacing leaves only the new rows');
select matches(
  tests.call('editor', $$select public.replace_recipient_rows('0190f000-0000-7000-8000-0000000000f4', '{}')$$),
  '^22023 invalid', 'rows must be a list');

select is(
  tests.call('editor', format($$select public.update_recipient_row(
    (select id from public.recipient_rows where list_id = %L), '{"Name": "Y"}')$$,
    '0190f000-0000-7000-8000-0000000000f4')),
  'no error', 'editors update a row');
select matches(
  tests.call('viewer', format($$select public.delete_recipient_rows(array(
    select id from public.recipient_rows where list_id = %L))$$, '0190f000-0000-7000-8000-0000000000f4')),
  '^CN011 forbidden', 'viewers cannot delete rows');
select is(
  tests.call('editor', format($$select public.delete_recipient_rows(array(
    select id from public.recipient_rows where list_id = %L))$$, '0190f000-0000-7000-8000-0000000000f4')),
  'no error', 'editors delete rows');
select is((select row_count from public.recipient_lists where id = '0190f000-0000-7000-8000-0000000000f4'), 0,
  'the count follows');

-- Photos and files ---------------------------------------------------------------------------------

select tests.add_file('p1');
select tests.add_file('p2');
select is(
  tests.call('editor', format($$select public.put_recipient_photos('0190f000-0000-7000-8000-0000000000f4',
    jsonb_build_array(
      jsonb_build_object('fileKey', 'a.png', 'fileName', 'A.png', 'mime', 'image/png', 'size', 10,
        'width', 1, 'height', 1, 'sha256', %L),
      jsonb_build_object('fileKey', 'a.png', 'fileName', 'A2.png', 'mime', 'image/png', 'size', 10,
        'width', 2, 'height', 2, 'sha256', %L)))$$, tests.sha('p1'), tests.sha('p2'))),
  'no error', 'editors put photos');
select is(
  (select file_name || ':' || width from public.recipient_photos
   where list_id = '0190f000-0000-7000-8000-0000000000f4'),
  'A2.png:2', 'the last photo for a key wins');
select is((select photo_count from public.recipient_lists where id = '0190f000-0000-7000-8000-0000000000f4'), 1,
  'the list counts it');

select tests.become('editor');
select is(
  (select public.put_recipient_photos('0190f000-0000-7000-8000-0000000000f4',
    jsonb_build_array(jsonb_build_object('fileKey', 'a.png', 'fileName', 'A.png', 'mime', 'image/png',
      'size', 10, 'width', 1, 'height', 1, 'sha256', tests.sha('p1')))) -> 'released'),
  jsonb_build_array(tests.sha('p2')), 'replacing a photo frees the old file');
select is(
  (select array_agg(h) from public.delete_recipient_list('0190f000-0000-7000-8000-0000000000f4') h),
  array[tests.sha('p1')], 'deleting a list frees its photo files');
select tests.become('postgres');
select is((select count(*)::int from public.team_files where sha256 in (tests.sha('p1'), tests.sha('p2'))), 0,
  'the file rows are gone');

select is(
  (select count(*)::int from public.team_files where sha256 = tests.sha('file')), 1,
  'a file still in use stays');
select matches(tests.call('editor', format('select public.delete_batch(%L)', tests.id('batch'))),
  '^CN011 forbidden', 'editors cannot delete batches');
select matches(tests.call('editor', format('select public.delete_project(%L)', tests.id('project'))),
  '^CN041 project_has_batches', 'a project with batches stays');

select tests.become('admin');
delete from public.batches where project_id = tests.id('project') and id <> tests.id('batch');
select is((select array_agg(h) from public.delete_batch(tests.id('batch')) h), null,
  'deleting a batch frees nothing still in use');
select is((select array_agg(h) from public.delete_asset((select id from public.assets limit 1)) h), null,
  'nor does deleting the asset while the list photo uses the file');
select is((select array_agg(h) from public.delete_folder(tests.id('folder')) h), array[tests.sha('file')],
  'deleting the folder frees the last file');
select tests.become('postgres');

select * from finish();
rollback;
