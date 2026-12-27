-- Design soft locks: acquire, renew, release, break, expiry, and the document guard.
begin;
\ir _helpers.psql
select tests.setup_team();
select tests.setup_content();
delete from public.design_locks;

select plan(29);

create function tests.lock(who text, fn text) returns text language sql as $$
  select tests.error_as(who, format('select public.%s(%L)', fn, tests.id('design')))
$$;
create function tests.edit(who text) returns text language sql as $$
  select tests.error_as(who, format(
    'update public.designs set document = %L where id = %L', jsonb_build_object('by', who), tests.id('design')))
$$;
create function tests.holder() returns text language sql as $$
  select coalesce((select case holder when tests.id('editor') then 'editor' when tests.id('admin') then 'admin'
    when tests.id('owner') then 'owner' end from public.design_locks where design_id = tests.id('design')), 'none')
$$;

select is(tests.lock('editor', 'acquire_design_lock'), 'no error', 'editor takes the lock');
select is(tests.holder(), 'editor', 'editor holds it');
select is(
  (select expires_at - acquired_at from public.design_locks where design_id = tests.id('design')),
  interval '90 seconds', 'for 90 seconds');
select is(tests.run_as('viewer', 'select 1 from public.design_locks'), 'rows 1', 'members see locks');
select is(tests.run_as('outsider', 'select 1 from public.design_locks'), 'rows 0', 'an outsider sees none');

select matches(tests.lock('admin', 'acquire_design_lock'), '^CN030 design_locked', 'nobody else takes it');
select matches(tests.lock('viewer', 'acquire_design_lock'), '^CN011 forbidden', 'viewers cannot lock');
select matches(tests.lock('outsider', 'acquire_design_lock'), '^CN012 not_found', 'outsiders cannot lock');
select matches(tests.lock('anon', 'acquire_design_lock'), '^42501', 'anon cannot lock');
select is(tests.run_as('editor', format(
  'insert into public.design_locks (design_id, team_id, holder, expires_at) values (%L, %L, %L, now())',
  tests.id('design'), tests.id('team'), tests.id('editor'))), '42501', 'locks are written through RPCs only');

select is(tests.edit('editor'), 'no error', 'the holder edits the document');
select matches(tests.edit('admin'), '^CN030 design_locked', 'others cannot edit the document');
select is(tests.error_as('admin', format('update public.designs set name = %L where id = %L', 'Renamed', tests.id('design'))),
  'no error', 'others can still rename');
select is(tests.error_as('admin', format('select public.renew_design_lock(%L)', tests.id('design'))) ~ '^CN031 lock_lost',
  true, 'others cannot renew');

update public.design_locks set acquired_at = now() - interval '1 minute', expires_at = now() + interval '1 second';
select is(tests.lock('editor', 'renew_design_lock'), 'no error', 'the holder renews');
select is(
  (select expires_at = now() + interval '90 seconds' and acquired_at = now() - interval '1 minute'
   from public.design_locks where design_id = tests.id('design')),
  true, 'renewing extends the lock and keeps acquired_at');

-- Expiry.
update public.design_locks set expires_at = now() - interval '1 second';
select is(tests.edit('admin'), 'no error', 'an expired lock does not block');
select is(tests.lock('admin', 'acquire_design_lock'), 'no error', 'an expired lock can be taken');
select is(tests.holder(), 'admin', 'admin holds it now');
select matches(tests.lock('editor', 'renew_design_lock'), '^CN031 lock_lost', 'the old holder lost it');

-- Release and break.
select is(tests.lock('editor', 'release_design_lock'), 'no error', 'releasing a lock you do not hold');
select is(tests.holder(), 'admin', 'changes nothing');
select is(tests.lock('admin', 'release_design_lock'), 'no error', 'the holder releases');
select is(tests.holder(), 'none', 'the lock is gone');

select tests.lock('editor', 'acquire_design_lock');
select matches(tests.lock('editor', 'break_design_lock'), '^CN011 forbidden', 'editors cannot break locks');
select matches(tests.lock('viewer', 'break_design_lock'), '^CN011 forbidden', 'viewers cannot break locks');
select is(tests.lock('admin', 'break_design_lock') || '/' || tests.holder(), 'no error/none', 'admins break locks');
select tests.lock('editor', 'acquire_design_lock');
select is(tests.lock('owner', 'break_design_lock') || '/' || tests.holder(), 'no error/none', 'owners break locks');

select tests.lock('editor', 'acquire_design_lock');
delete from public.team_members where team_id = tests.id('team') and user_id = tests.id('editor');
select is(tests.holder(), 'none', 'a removed member loses their locks');

select * from finish();
rollback;
