create index photo_drafts_by_expiry on public.photo_drafts (expires_at);
create index photo_cleanup_by_account on public.photo_cleanup_jobs (account_id);

create function public.prepare_media_cleanup(owner_id uuid default null)
returns setof text language plpgsql security definer set search_path = ''
as $$
declare
  candidates uuid[];
begin
  -- Lock first, then check again in a fresh snapshot in case confirmation just committed.
  select array(
    select d.id from public.photo_drafts d
    where d.expires_at <= now() and (owner_id is null or d.account_id = owner_id)
      and not exists (select from public.garments g where g.account_id = d.account_id and g.draft_id = d.id)
    order by d.expires_at limit 100 for update skip locked
  ) into candidates;

  with expired as (
    delete from public.photo_drafts d where d.id = any(candidates)
      and not exists (select from public.garments g where g.account_id = d.account_id and g.draft_id = d.id)
    returning d.account_id, d.photo_path
  )
  insert into public.photo_cleanup_jobs (account_id, photo_path)
    select account_id, photo_path from expired
  on conflict do nothing;

  -- Include unfinished uploads and files whose garment has already been removed.
  insert into public.photo_cleanup_jobs (account_id, photo_path)
    select j.account_id, o.name from public.account_cleanup_jobs j
    join public.accounts a on a.id = j.account_id and a.status = 'deleting'
    join storage.objects o on o.bucket_id = 'wardrobe-photos'
      and split_part(o.name, '/', 1) = j.account_id::text
    where ($1 is null or j.account_id = $1)
      and not exists (select from public.photo_cleanup_jobs p where p.photo_path = o.name)
    limit 100
  on conflict do nothing;

  return query select p.photo_path from public.photo_cleanup_jobs p
    where (owner_id is null or p.account_id = owner_id)
    order by p.created_at, p.photo_path limit 100;
end;
$$;

create function public.finish_media_cleanup(owner_id uuid, removed text[])
returns setof uuid language plpgsql security definer set search_path = ''
as $$
begin
  -- A lost Storage response is safe to retry. Never delete storage.objects directly.
  delete from public.photo_cleanup_jobs p
  where p.photo_path = any(removed) and (owner_id is null or p.account_id = owner_id)
    and not exists (select from storage.objects o
      where o.bucket_id = 'wardrobe-photos' and o.name = p.photo_path);

  return query select j.account_id from public.account_cleanup_jobs j
    join public.accounts a on a.id = j.account_id and a.status = 'deleting'
    where (owner_id is null or j.account_id = owner_id)
      and not exists (select from public.photo_cleanup_jobs p where p.account_id = j.account_id)
      and not exists (select from storage.objects o where o.bucket_id = 'wardrobe-photos'
        and split_part(o.name, '/', 1) = j.account_id::text)
    order by j.requested_at limit 10;
end;
$$;

revoke execute on function public.prepare_media_cleanup(uuid), public.finish_media_cleanup(uuid, text[])
  from public, anon, authenticated;
grant execute on function public.prepare_media_cleanup(uuid), public.finish_media_cleanup(uuid, text[])
  to service_role;
