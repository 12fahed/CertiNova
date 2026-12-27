-- P8: batches keep the directory key that signed them. Directory key IDs are 16 lower-case hex
-- characters (SHA-256 of the public key, first 8 bytes), not UUIDs. Nothing wrote key_id before P8,
-- so no value is carried over.

alter table public.batches alter column key_id type text using null;
alter table public.batches add constraint batches_key_id_format
  check (key_id is null or key_id ~ '^[0-9a-f]{16}$');

drop function public.create_batch(uuid, text, text, uuid, uuid, uuid, jsonb, jsonb, uuid[], uuid);

create function public.create_batch(
  project_id uuid, kind text, status text default 'draft', design_id uuid default null,
  recipient_list_id uuid default null, key_id text default null, options jsonb default null,
  rows jsonb default '[]', photo_ids uuid[] default '{}', id uuid default null
) returns public.batches
language plpgsql volatile set search_path = '' as $$
#variable_conflict use_variable
declare
  team uuid;
  version uuid;
  batch public.batches;
begin
  select p.team_id into team from public.projects p where p.id = create_batch.project_id;
  perform private.require_role(team, 'admin');
  if design_id is not null then
    if not exists (
      select 1 from public.designs d where d.id = design_id and d.project_id = create_batch.project_id
    ) then
      perform private.invalid('Design is in another project');
    end if;
    version := private.version_for_issue(design_id);
  end if;
  if recipient_list_id is not null and not exists (
    select 1 from public.recipient_lists l
    where l.id = recipient_list_id and l.project_id = create_batch.project_id
  ) then
    perform private.invalid('Recipient list is in another project');
  end if;

  insert into public.batches (id, team_id, project_id, design_id, design_version_id,
    recipient_list_id, key_id, kind, status, options)
  values (coalesce(create_batch.id, private.uuid_v7()), team, project_id, design_id, version,
    recipient_list_id, key_id, kind,
    case when status in ('draft', 'issuing') then status else 'issuing' end, options)
  returning * into batch;
  perform private.add_batch_content(batch, rows, photo_ids);
  update public.batches b set status = create_batch.status where b.id = batch.id
  returning * into batch;
  return batch;
end
$$;

revoke execute on function public.create_batch(uuid, text, text, uuid, uuid, text, jsonb, jsonb, uuid[], uuid) from public, anon;
grant execute on function public.create_batch(uuid, text, text, uuid, uuid, text, jsonb, jsonb, uuid[], uuid) to authenticated;
