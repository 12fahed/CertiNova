-- Functions: nothing runs for anon or authenticated unless granted here.

revoke execute on all functions in schema private from public;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema private to service_role;

-- Called by policies, column defaults and invoker triggers.
grant execute on function private.uuid_v7(), private.fail(text, text, text),
  private.role_rank(text), private.team_role(uuid), private.has_role(uuid, text),
  private.is_member(uuid), private.teams_with_role(text), private.teammate_ids(),
  private.file_team(text), private.file_declared_size(text) to authenticated;

grant execute on function public.keep_alive() to anon, authenticated;
grant execute on function public.team_limits(), public.create_team(text, uuid),
  public.transfer_ownership(uuid, uuid), public.create_invite(uuid, text),
  public.revoke_invite(uuid), public.invite_preview(text), public.accept_invite(text),
  public.acquire_design_lock(uuid), public.renew_design_lock(uuid),
  public.release_design_lock(uuid), public.break_design_lock(uuid) to authenticated;
