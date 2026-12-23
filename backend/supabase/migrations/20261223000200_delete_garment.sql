-- Dosya kaldırılana kadar iş, hesap silinse bile kalır.
create table public.photo_cleanup_jobs (
  photo_path text primary key,
  account_id uuid not null,
  created_at timestamptz not null default now(),
  check (split_part(photo_path, '/', 1) = account_id::text
    and photo_path ~ '^[0-9a-f-]+/[0-9a-f-]+\.jpg$')
);
alter table public.photo_cleanup_jobs enable row level security;
revoke all on public.photo_cleanup_jobs from public, anon, authenticated, service_role;
grant select, delete on public.photo_cleanup_jobs to service_role;

-- save_favorite, remove_favorite ve delete_garment aynı hesap kilidini kullanır.
-- https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS
create or replace function public.remove_favorite(favorite_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.accounts where id = auth.uid() and status = 'active' for update;
  if found then
    delete from public.favorites where account_id = auth.uid() and id = favorite_id;
  end if;
end;
$$;

create function public.delete_garment(garment_id uuid, confirmed_favorite_ids uuid[])
returns table (result text, favorites jsonb)
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  item public.garments;
  affected uuid[];
begin
  -- Etiket güncellemesi önce parçayı, sürüm tetikleyicisinde hesabı kilitler.
  select * into item from public.garments g
  where g.account_id = owner_id and g.id = garment_id for no key update;
  perform 1 from public.accounts where id = owner_id and status = 'active' for update;
  if not found then
    raise exception 'Inactive account' using errcode = '42501';
  end if;
  if item.id is null then
    return query select 'missing', '[]'::jsonb;
    return;
  end if;

  affected := array(select i.favorite_id from public.favorite_items i
    where i.account_id = owner_id and i.garment_id = item.id order by i.favorite_id);
  -- NULL yalnız önizlemedir. Boş dizi, favori bulunmadığının açık onayıdır.
  if confirmed_favorite_ids is null or affected <> array(
    select id from unnest(confirmed_favorite_ids) as ids(id) order by id
  ) then
    return query
      select case when confirmed_favorite_ids is null then 'preview' else 'changed' end,
        coalesce(jsonb_agg(combination order by combination.id), '[]'::jsonb)
      from (
        select i.favorite_id as id, array_agg(g.name order by g.id) as names
        from public.favorite_items i
        join public.garments g on g.account_id = i.account_id and g.id = i.garment_id
        where i.account_id = owner_id and i.favorite_id = any(affected)
        group by i.favorite_id
      ) combination;
    return;
  end if;

  delete from public.favorites where account_id = owner_id and id = any(affected);
  delete from public.garments where account_id = owner_id and id = item.id;
  -- Aynı fotoğrafa taslaktan erişimi ve gecikmiş onayla yeniden kaydı engelle.
  update public.photo_drafts set discarded_at = now()
    where account_id = owner_id and id = item.draft_id;
  insert into public.photo_cleanup_jobs (account_id, photo_path) values (owner_id, item.photo_path);
  return query select 'deleted', '[]'::jsonb;
end;
$$;

revoke execute on function public.delete_garment(uuid, uuid[]) from public, anon;
grant execute on function public.delete_garment(uuid, uuid[]) to authenticated;
