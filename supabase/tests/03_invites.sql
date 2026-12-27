-- Invite links: create, preview, accept, expiry, revocation, reuse and the member limit.
begin;
\ir _helpers.psql
select tests.setup_team();

select plan(33);

-- Creates an invite as someone and keeps the raw token in a temp table under a label.
create temp table tokens (label text primary key, invite_id uuid, token text);
grant all on tokens to public;
create function tests.invite(who text, role text, label text) returns text language plpgsql as $$
declare
  result text := 'no error';
begin
  perform tests.become(who);
  begin
    insert into tokens
    select label, i.invite_id, i.token from public.create_invite(tests.id('team'), role) i;
  exception when others then
    result := sqlstate || ' ' || sqlerrm;
  end;
  perform tests.become('postgres');
  return result;
end
$$;
create function tests.accept(who text, label text) returns text language sql as $$
  select tests.error_as(who, format('select public.accept_invite(%L)',
    coalesce((select token from tokens where tokens.label = accept.label), label)))
$$;

-- Create -------------------------------------------------------------------------------------------

select is(tests.invite('owner', 'editor', 'e1'), 'no error', 'owner invites an editor');
select is(tests.invite('owner', 'admin', 'a1'), 'no error', 'owner invites an admin');
select is(tests.invite('admin', 'viewer', 'v1'), 'no error', 'admin invites a viewer');
select matches(tests.invite('admin', 'admin', 'x'), '^CN011', 'admin cannot invite an admin');
select matches(tests.invite('editor', 'viewer', 'x'), '^CN011', 'editor cannot invite');
select matches(tests.invite('viewer', 'viewer', 'x'), '^CN011', 'viewer cannot invite');
select matches(tests.invite('outsider', 'viewer', 'x'), '^CN011', 'an outsider cannot invite');
select matches(tests.invite('anon', 'viewer', 'x'), '^42501', 'anon cannot invite');
select matches(tests.invite('owner', 'owner', 'x'), '^CN013 invalid_role', 'nobody invites an owner');

select ok((select token ~ '^[A-Za-z0-9_-]{43}$' from tokens where label = 'e1'), 'the token is 32 random bytes');
select is(
  (select expires_at - created_at from public.team_invites where id = (select invite_id from tokens where label = 'e1')),
  interval '7 days', 'invites last 7 days');
select is(
  (select count(*)::int from private.invite_tokens t join tokens using (invite_id)
   where t.token_hash = sha256(convert_to(tokens.token, 'UTF8'))),
  3, 'only the SHA-256 of each token is stored');

select is(tests.run_as('viewer', format('select 1 from public.team_invites where team_id = %L', tests.id('team'))),
  'rows 3', 'members see invites');
select is(tests.run_as('outsider', 'select 1 from public.team_invites'), 'rows 0', 'an outsider sees no invites');
select is(tests.run_as('owner', format('insert into public.team_invites (team_id, role) values (%L, %L)',
  tests.id('team'), 'viewer')), '42501', 'invites are created through create_invite only');
select is(tests.run_as('owner', 'update public.team_invites set revoked_at = now()'), '42501',
  'invites are not updated directly');

-- Preview and accept -------------------------------------------------------------------------------

select is(
  (select tests.run_as('newcomer', format('select * from public.invite_preview(%L) where status = %L and role = %L',
    token, 'pending', 'editor')) from tokens where label = 'e1'),
  'rows 1', 'the preview shows the role and status');
select is(tests.accept('anon', 'e1'), '42501 permission denied for function accept_invite',
  'anon cannot accept');
select matches(tests.accept('newcomer', 'not-a-token'), '^CN020 invite_not_found', 'an unknown token fails');
select is(tests.accept('newcomer', 'e1'), 'no error', 'the newcomer accepts');
select is(
  (select role from public.team_members where team_id = tests.id('team') and user_id = tests.id('newcomer')),
  'editor', 'the newcomer is an editor');
select ok(
  (select accepted_at is not null and accepted_by = tests.id('newcomer') from public.team_invites
   where id = (select invite_id from tokens where label = 'e1')),
  'the invite is marked used');
select matches(tests.accept('outsider', 'e1'), '^CN023 invite_used', 'an invite works once');
select matches(tests.accept('viewer', 'v1'), '^CN024 already_member', 'members cannot accept again');

update public.team_invites set expires_at = now() - interval '1 second'
where id = (select invite_id from tokens where label = 'v1');
select matches(tests.accept('outsider', 'v1'), '^CN021 invite_expired', 'an expired invite fails');

select is(tests.error_as('editor', format('select public.revoke_invite(%L)',
  (select invite_id from tokens where label = 'a1'))), 'CN011 forbidden', 'editor cannot revoke');
select is(tests.run_as('admin', format('select from public.revoke_invite(%L)',
  (select invite_id from tokens where label = 'a1'))), 'rows 1', 'admin revokes');
select matches(tests.accept('outsider', 'a1'), '^CN022 invite_revoked', 'a revoked invite fails');

-- Member limit: members plus pending invites --------------------------------------------------------

-- 5 members now and no pending invites; 5 more invites fill the team.
select is(tests.invite('owner', 'viewer', 'l1') || tests.invite('owner', 'viewer', 'l2')
  || tests.invite('owner', 'viewer', 'l3') || tests.invite('owner', 'viewer', 'l4')
  || tests.invite('owner', 'viewer', 'l5'), repeat('no error', 5), 'invites up to the limit');
select matches(tests.invite('owner', 'viewer', 'l6'), '^CN001 member_limit',
  'pending invites count towards the limit');

update public.team_invites set expires_at = now() - interval '1 second'
where id = (select invite_id from tokens where label = 'l5');
select is(tests.invite('owner', 'viewer', 'l6'), 'no error', 'expired invites free their seat');

select is(tests.accept('outsider', 'l1'), 'no error', 'accepting keeps the count');

-- A member added outside invites fills the last seat.
insert into public.team_members (team_id, user_id, role)
values (tests.id('team'), tests.create_user(gen_random_uuid(), 'extra@example.test'), 'viewer');
select tests.create_user('0190f000-0000-7000-8000-0000000000c9', 'late@example.test');
select matches(tests.accept('0190f000-0000-7000-8000-0000000000c9', 'l2'), '^CN001 member_limit',
  'a full team refuses a pending invite');

select * from finish();
rollback;
