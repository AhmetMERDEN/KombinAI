create table public.outfit_ranking_limits (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  attempts timestamptz[] not null default '{}'
);
alter table public.outfit_ranking_limits enable row level security;
revoke all on public.outfit_ranking_limits from public, anon, authenticated;
grant select, insert, update on public.outfit_ranking_limits to service_role;

create function public.take_outfit_ranking(owner_id uuid, expected_version text, garment_ids uuid[])
returns jsonb language plpgsql set search_path = ''
as $$
declare
  items jsonb;
  recent timestamptz[];
  started timestamptz;
begin
  -- Keep the snapshot stable until quota reservation, never during the model call.
  perform 1 from public.accounts where id = owner_id and status = 'active'
    and wardrobe_version::text = expected_version for share;
  if not found or garment_ids is null or cardinality(garment_ids) not between 1 and 120 then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object('id', id, 'category', category, 'color', color, 'subtype', subtype))
    into items from public.garments where account_id = owner_id and id = any(garment_ids);
  if items is null or jsonb_array_length(items) <> cardinality(garment_ids) then return null; end if;

  insert into public.outfit_ranking_limits(account_id) values (owner_id) on conflict do nothing;
  select attempts into recent from public.outfit_ranking_limits where account_id = owner_id for update;
  started := clock_timestamp();
  recent := array(select t from unnest(recent) t where t > started - interval '1 hour');
  if cardinality(recent) >= 40 then return jsonb_build_object('status', 'rate_limited'); end if;

  update public.outfit_ranking_limits set attempts = array_append(recent, started)
    where account_id = owner_id;
  return jsonb_build_object('status', 'ready', 'garments', items);
end;
$$;
revoke execute on function public.take_outfit_ranking(uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.take_outfit_ranking(uuid, text, uuid[]) to service_role;
