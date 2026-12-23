create function public.save_favorite(garment_ids uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  sorted_ids uuid[];
  saved_id uuid;
begin
  -- Aynı hesabın eşzamanlı kayıtlarını tekilleştirme kontrolünden önce sırala.
  perform 1 from public.accounts where id = owner_id and status = 'active' for update;
  if not found then
    raise exception 'Inactive account' using errcode = '42501';
  end if;

  if garment_ids is null or array_ndims(garment_ids) <> 1 or cardinality(garment_ids) not between 1 and 5 then
    raise exception 'Invalid garments' using errcode = '22023';
  end if;
  select array_agg(id order by id) into sorted_ids
  from public.garments where account_id = owner_id and id = any(garment_ids);
  if cardinality(sorted_ids) is distinct from cardinality(garment_ids) then
    raise exception 'Invalid garments' using errcode = '22023';
  end if;

  select favorite_id into saved_id from public.favorite_items
  where account_id = owner_id
  group by favorite_id having array_agg(garment_id order by garment_id) = sorted_ids;
  if found then
    return saved_id;
  end if;

  insert into public.favorites (account_id) values (owner_id) returning id into saved_id;
  insert into public.favorite_items (account_id, favorite_id, garment_id)
    select owner_id, saved_id, unnest(sorted_ids);
  return saved_id;
end;
$$;

create function public.remove_favorite(favorite_id uuid)
returns void language sql security definer set search_path = ''
as $$
  delete from public.favorites f using public.accounts a
  where a.id = auth.uid() and a.status = 'active'
    and f.account_id = a.id and f.id = favorite_id;
$$;

create function public.list_favorites()
returns table (id uuid, created_at timestamptz, garments jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.id, f.created_at, jsonb_agg(jsonb_build_object(
    'id', g.id, 'name', g.name, 'category', g.category, 'color', g.color,
    'subtype', g.subtype, 'photo_path', g.photo_path, 'updated_at', g.updated_at
  ) order by g.id)
  from public.favorites f
  join public.favorite_items i on i.account_id = f.account_id and i.favorite_id = f.id
  join public.garments g on g.account_id = i.account_id and g.id = i.garment_id
  where f.account_id = auth.uid()
  group by f.account_id, f.id
  order by f.created_at desc, f.id;
$$;

revoke execute on function public.save_favorite(uuid[]), public.remove_favorite(uuid),
  public.list_favorites() from public, anon;
grant execute on function public.save_favorite(uuid[]), public.remove_favorite(uuid),
  public.list_favorites() to authenticated;
