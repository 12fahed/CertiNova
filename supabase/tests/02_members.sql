-- Teams and members: who sees, renames, deletes and changes roles; the last-owner rule.
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(46);

-- Teams --------------------------------------------------------------------------------------------

select is(tests.run_as('owner', $$select 1 from public.teams$$), 'rows 2', 'owner sees T and own team');
select is(tests.run_as('viewer', format('select 1 from public.teams where id = %L', tests.id('team'))),
  'rows 1', 'viewer sees the team');
select is(tests.run_as('outsider', format('select 1 from public.teams where id = %L', tests.id('team'))),
  'rows 0', 'an outsider does not see the team');
select is(tests.run_as('anon', 'select 1 from public.teams'), '42501', 'anon cannot read teams');

select is(tests.run_as('owner', format('update public.teams set name = %L where id = %L', 'A', tests.id('team'))),
  'rows 1', 'owner renames the team');
select is(tests.run_as('admin', format('update public.teams set name = %L where id = %L', 'B', tests.id('team'))),
  'rows 1', 'admin renames the team');
select is(tests.run_as('editor', format('update public.teams set name = %L where id = %L', 'C', tests.id('team'))),
  'rows 0', 'editor cannot rename the team');
select is(tests.run_as('viewer', format('update public.teams set name = %L where id = %L', 'D', tests.id('team'))),
  'rows 0', 'viewer cannot rename the team');
select is(tests.run_as('outsider', format('update public.teams set name = %L where id = %L', 'E', tests.id('team'))),
  'rows 0', 'an outsider cannot rename the team');
select is(tests.run_as('owner', format('insert into public.teams (name) values (%L)', 'X')),
  '42501', 'teams are created through create_team only');

select is(tests.run_as('outsider', $$select public.create_team('Side project', '0190f000-0000-7000-8000-0000000000e1')$$),
  'rows 1', 'create_team works');
select is(
  (select role from public.team_members
   where team_id = '0190f000-0000-7000-8000-0000000000e1' and user_id = tests.id('outsider')),
  'owner', 'the creator owns the new team');
select is(tests.run_as('anon', $$select public.create_team('No')$$), '42501', 'anon cannot create teams');

insert into public.team_members (team_id, user_id, role)
values ('0190f000-0000-7000-8000-0000000000e1', tests.id('admin'), 'admin'),
  ('0190f000-0000-7000-8000-0000000000e1', tests.id('editor'), 'editor');
select is(tests.run_as('admin', $$delete from public.teams where id = '0190f000-0000-7000-8000-0000000000e1'$$),
  'rows 0', 'admin cannot delete the team');
select is(tests.run_as('editor', $$delete from public.teams where id = '0190f000-0000-7000-8000-0000000000e1'$$),
  'rows 0', 'editor cannot delete the team');
select is(tests.run_as('outsider', $$delete from public.teams where id = '0190f000-0000-7000-8000-0000000000e1'$$),
  'rows 1', 'owner deletes the team');
select is((select count(*)::int from public.team_members where team_id = '0190f000-0000-7000-8000-0000000000e1'),
  0, 'members go with the team');

-- Members ------------------------------------------------------------------------------------------

select is(tests.run_as('viewer', format('select 1 from public.team_members where team_id = %L', tests.id('team'))),
  'rows 4', 'members see all members');
select is(tests.run_as('outsider', format('select 1 from public.team_members where team_id = %L', tests.id('team'))),
  'rows 0', 'an outsider sees no members');
select is(tests.run_as('anon', 'select 1 from public.team_members'), '42501', 'anon cannot read members');
select is(
  tests.run_as('owner', format('insert into public.team_members (team_id, user_id, role) values (%L, %L, %L)',
    tests.id('team'), tests.id('outsider'), 'viewer')),
  '42501', 'members join through invites only');
select is(
  tests.run_as('owner', format('update public.team_members set user_id = %L where user_id = %L',
    tests.id('outsider'), tests.id('viewer'))),
  '42501', 'only the role column is writable');

create function tests.set_role(who text, target text, role text) returns text language sql as $$
  select tests.error_as(who, format(
    'update public.team_members set role = %L where team_id = %L and user_id = %L',
    role, tests.id('team'), tests.id(target)))
$$;
create function tests.remove(who text, target text) returns text language sql as $$
  select tests.run_as(who, format(
    'delete from public.team_members where team_id = %L and user_id = %L', tests.id('team'), tests.id(target)))
$$;
create function tests.role_of(target text) returns text language sql as $$
  select role from public.team_members where team_id = tests.id('team') and user_id = tests.id(target)
$$;

select is(tests.set_role('admin', 'viewer', 'editor'), 'no error', 'admin changes viewer to editor');
select is(tests.role_of('viewer'), 'editor', 'the role changed');
select is(tests.set_role('admin', 'viewer', 'viewer'), 'no error', 'admin changes editor to viewer');
select matches(tests.set_role('admin', 'viewer', 'admin'), '^CN011', 'admin cannot promote to admin');
select matches(tests.set_role('admin', 'editor', 'owner'), '^CN011', 'admin cannot promote to owner');
select matches(tests.set_role('admin', 'owner', 'viewer'), '^CN011', 'admin cannot demote an owner');
select is(tests.remove('admin', 'owner'), 'CN011', 'admin cannot remove an owner');
select is(tests.set_role('editor', 'viewer', 'editor'), 'no error', 'editor update touches nothing');
select is(tests.role_of('viewer'), 'viewer', 'editor cannot change roles');
select is(tests.remove('viewer', 'editor'), 'rows 0', 'viewer cannot remove others');
select is(tests.remove('outsider', 'viewer'), 'rows 0', 'an outsider cannot remove members');

select matches(tests.set_role('owner', 'owner', 'admin'), '^CN010 last_owner', 'the last owner cannot step down');
select is(tests.remove('owner', 'owner'), 'CN010', 'the last owner cannot leave');

select is(tests.set_role('owner', 'editor', 'admin'), 'no error', 'owner promotes to admin');
select matches(tests.set_role('admin', 'editor', 'viewer'), '^CN011', 'admin cannot demote another admin');
select is(tests.remove('admin', 'editor'), 'CN011', 'admin cannot remove another admin');
select is(tests.set_role('owner', 'editor', 'editor'), 'no error', 'owner demotes an admin');

select is(tests.remove('admin', 'viewer'), 'rows 1', 'admin removes a viewer');
select is(tests.remove('editor', 'editor'), 'rows 1', 'members leave');

-- Ownership ----------------------------------------------------------------------------------------

select matches(tests.error_as('admin', format('select public.transfer_ownership(%L, %L)', tests.id('team'), tests.id('admin'))),
  '^CN011', 'admin cannot transfer ownership');
select is(tests.error_as('owner', format('select public.transfer_ownership(%L, %L)', tests.id('team'), tests.id('admin'))),
  'no error', 'owner transfers ownership');
select is(tests.role_of('admin') || '/' || tests.role_of('owner'), 'owner/admin', 'roles swapped');

-- Deleting the account of the last owner promotes the longest-standing admin.
delete from auth.users where id = tests.id('admin');
select is(tests.role_of('owner'), 'owner', 'an heir becomes owner');
select is((select count(*)::int from public.teams where created_by = tests.id('admin')), 0,
  'the deleted user''s team of one is gone');

select * from finish();
rollback;
