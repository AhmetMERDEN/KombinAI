create function public.valid_garment_features(category text, features jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  seasons jsonb := coalesce(features->'seasons', '[]');
begin
  if jsonb_typeof(features) is distinct from 'object' or jsonb_typeof(seasons) <> 'array' then
    return false;
  end if;
  return features - array['fabricLook','texture','pattern','fit','style','seasons'] = '{}'
    and (not features ? 'fabricLook' or features->'fabricLook' in
      ('"knit"','"denim"','"leather"','"suede"','"satin"','"woven"'))
    and (not features ? 'texture' or features->'texture' in ('"smooth"','"textured"','"ribbed"','"fuzzy"'))
    and (not features ? 'pattern' or features->'pattern' in
      ('"solid"','"striped"','"checked"','"floral"','"dotted"','"graphic"','"animal"'))
    and (not features ? 'fit' or (category in ('top','bottom','one_piece','outerwear')
      and features->'fit' in ('"slim"','"regular"','"loose"','"oversized"')))
    and (not features ? 'style' or features->'style' in ('"casual"','"classic"','"sport"','"formal"','"street"'))
    and jsonb_array_length(seasons) <= 4
    and seasons <@ '["spring","summer","fall","winter"]'
    and jsonb_array_length(seasons) = (select count(distinct value) from jsonb_array_elements(seasons));
end;
$$;

alter table public.garments add column features jsonb not null default '{}'
  check (public.valid_garment_features(category, features));
grant update(features) on public.garments to authenticated;

alter table public.photo_drafts add constraint valid_analysis_features check (
  not analysis_labels ? 'features' or
  public.valid_garment_features(analysis_labels->>'category', analysis_labels->'features')
);

create or replace function public.confirm_photo(owner_id uuid, draft_id uuid, corrections jsonb)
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
    insert into public.garments(account_id, draft_id, name, category, color, subtype, features)
    values (owner_id, draft.id, labels->>'name', labels->>'category', labels->>'color', labels->>'subtype',
      coalesce(labels->'features', case when labels->>'category' = draft.analysis_labels->>'category'
        then draft.analysis_labels->'features' else (draft.analysis_labels->'features') - 'fit' end, '{}'))
    returning * into saved;
  end if;

  return jsonb_build_object('id', saved.id, 'name', saved.name, 'category', saved.category,
    'color', saved.color, 'subtype', saved.subtype, 'photoPath', saved.photo_path,
    'updatedAt', saved.updated_at, 'features', saved.features);
end;
$$;

create or replace function public.take_outfit_ranking(owner_id uuid, expected_version text, garment_ids uuid[])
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

  select jsonb_agg(jsonb_build_object('id', id, 'category', category, 'color', color, 'subtype', subtype,
    'features', features))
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
