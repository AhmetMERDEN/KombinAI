-- Keep at most 20 timestamps per account, without draft IDs or model data.
create table public.photo_analysis_limits (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  attempts timestamptz[] not null default '{}'
);
alter table public.photo_analysis_limits enable row level security;
revoke all on public.photo_analysis_limits from public, anon, authenticated;
grant select, insert, update on public.photo_analysis_limits to service_role;

create function public.take_photo_analysis(owner_id uuid)
returns boolean language plpgsql set search_path = ''
as $$
declare
  recent timestamptz[];
  started timestamptz;
begin
  perform 1 from public.accounts where id = owner_id and status = 'active' for share;
  if not found then return false; end if;

  insert into public.photo_analysis_limits(account_id) values (owner_id)
    on conflict do nothing;
  -- Serialize concurrent calls across all Edge Function instances.
  select attempts into recent from public.photo_analysis_limits
    where account_id = owner_id for update;
  started := clock_timestamp();
  recent := array(select t from unnest(recent) t where t > started - interval '1 hour');
  if cardinality(recent) >= 20 then return false; end if;

  update public.photo_analysis_limits set attempts = array_append(recent, started)
    where account_id = owner_id;
  return true;
end;
$$;
revoke execute on function public.take_photo_analysis(uuid) from public, anon, authenticated;
grant execute on function public.take_photo_analysis(uuid) to service_role;
