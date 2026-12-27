create table public.account_styles (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  style text not null check (style in ('simple', 'sport', 'classic'))
);

alter table public.account_styles enable row level security;
revoke all on public.account_styles from public, anon, authenticated;

create function public.get_style()
returns text language sql stable security definer set search_path = ''
as $$
  select s.style
  from public.account_styles s
  join public.accounts a on a.id = s.account_id
  where a.id = auth.uid() and a.status = 'active';
$$;

create function public.set_style(value text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
begin
  -- Hesap silme isteğiyle aynı satırı kilitle.
  perform 1 from public.accounts where id = owner_id and status = 'active' for update;
  if not found then
    raise exception 'Inactive account' using errcode = '42501';
  end if;

  if value is null then
    delete from public.account_styles where account_id = owner_id;
  elsif value not in ('simple', 'sport', 'classic') then
    raise exception 'Invalid style' using errcode = '22023';
  else
    insert into public.account_styles (account_id, style) values (owner_id, value)
    on conflict (account_id) do update set style = excluded.style;
  end if;
end;
$$;

revoke execute on function public.get_style(), public.set_style(text) from public, anon;
grant execute on function public.get_style(), public.set_style(text) to authenticated;
