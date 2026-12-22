alter table public.photo_drafts add column analysis_labels jsonb;

-- Recheck ownership, expiry and discard under the same lock as the write.
create or replace function public.record_photo_analysis(owner_id uuid, draft_id uuid, labels jsonb)
returns boolean language plpgsql set search_path = ''
as $$
begin
  if public.photo_intake(owner_id, draft_id, 'reserve', null) is null then
    return false;
  end if;
  -- The first ready card wins even if an earlier request finishes later.
  update public.photo_drafts set analysis_labels = labels
  where account_id = owner_id and id = draft_id and analysis_labels is null;
  return found;
end;
$$;

create function public.confirm_photo(owner_id uuid, draft_id uuid, corrections jsonb)
returns jsonb language plpgsql set search_path = ''
as $$
declare
  draft public.photo_drafts;
  saved public.garments;
  labels jsonb;
begin
  -- The garment insert updates this account's wardrobe_version. Lock it first.
  perform 1 from public.accounts where id = owner_id and status = 'active' for no key update;
  if not found then return null; end if;

  select * into draft from public.photo_drafts d
  where d.account_id = owner_id and d.id = confirm_photo.draft_id for update;
  if not found then return null; end if;

  -- A lost response may be retried after expiry. Never overwrite the first save.
  select * into saved from public.garments g
  where g.account_id = owner_id and g.draft_id = draft.id;
  if not found then
    if not draft.uploaded or draft.discarded_at is not null or draft.expires_at <= clock_timestamp()
       or draft.analysis_labels->>'category' is null then return null; end if;

    labels := coalesce(corrections, draft.analysis_labels);
    insert into public.garments(account_id, draft_id, name, category, color, subtype)
    values (owner_id, draft.id, labels->>'name', labels->>'category', labels->>'color', labels->>'subtype')
    returning * into saved;
  end if;

  return jsonb_build_object('id', saved.id, 'name', saved.name, 'category', saved.category,
    'color', saved.color, 'subtype', saved.subtype, 'photoPath', saved.photo_path,
    'updatedAt', saved.updated_at);
end;
$$;

revoke execute on function public.record_photo_analysis(uuid,uuid,jsonb),
  public.confirm_photo(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.record_photo_analysis(uuid,uuid,jsonb),
  public.confirm_photo(uuid,uuid,jsonb) to service_role;
