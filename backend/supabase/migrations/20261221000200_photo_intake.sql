alter table public.photo_drafts
  add constraint unique_draft_id unique (id),
  alter column expires_at set default (now() + interval '24 hours'),
  add column content_hash text,
  add column discarded_at timestamptz,
  add column uploaded boolean not null default false;

-- Storage checks draft visibility through this same RLS policy.
alter policy read_drafts on public.photo_drafts using (
  account_id = (select id from public.accounts)
  and discarded_at is null and expires_at > now()
  and (content_hash is null or uploaded)
);

-- Lock the draft until the garment insert commits, including against discard.
create function public.check_garment_draft()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.photo_drafts d
  join public.accounts a on a.id = d.account_id
  where d.account_id = new.account_id and d.id = new.draft_id
    and a.status = 'active' and d.discarded_at is null
    and d.expires_at > clock_timestamp() and (d.content_hash is null or d.uploaded)
  for update of d;
  if not found then
    raise foreign_key_violation using message = 'Geçerli taslak bulunamadı.';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_garment_draft() from public, anon, authenticated;
create trigger check_garment_draft before insert or update of draft_id, account_id on public.garments
  for each row when (new.draft_id is not null) execute function public.check_garment_draft();

-- Only the Edge Function can reserve a path or acknowledge a Storage upload.
create function public.photo_intake(owner_id uuid, draft_id uuid, operation text, digest text)
returns jsonb language plpgsql set search_path = ''
as $$
declare
  draft public.photo_drafts;
begin
  perform 1 from public.accounts where id = owner_id and status = 'active' for share;
  if not found then return null; end if;

  if operation = 'reserve' and digest is not null then
    insert into public.photo_drafts(account_id, id, content_hash)
    values (owner_id, draft_id, digest) on conflict (id) do nothing;
  end if;

  select * into draft from public.photo_drafts d
  where d.account_id = owner_id and d.id = photo_intake.draft_id for update;
  if not found or draft.expires_at <= clock_timestamp() or exists (
    select 1 from public.garments g where g.account_id = owner_id and g.draft_id = draft.id
  ) then return null; end if;

  if operation = 'discard' then
    update public.photo_drafts set discarded_at = coalesce(discarded_at, now())
    where id = draft.id;
  elsif draft.discarded_at is not null or
        (digest is not null and digest is distinct from draft.content_hash) then
    return null;
  elsif operation = 'complete' and digest is not null then
    update public.photo_drafts set uploaded = true where id = draft.id;
    draft.uploaded := true;
  elsif operation <> 'reserve' or (digest is null and not draft.uploaded) then
    return null;
  end if;

  return jsonb_build_object('path', draft.photo_path, 'uploaded', draft.uploaded,
                            'expiresAt', draft.expires_at);
end;
$$;
revoke execute on function public.photo_intake(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.photo_intake(uuid,uuid,text,text) to service_role;
