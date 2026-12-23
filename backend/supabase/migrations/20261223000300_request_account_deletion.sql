create table public.account_cleanup_jobs (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  requested_at timestamptz not null default now()
);

alter table public.account_cleanup_jobs enable row level security;
revoke all on public.account_cleanup_jobs from public, anon, authenticated;
grant select, insert on public.account_cleanup_jobs to service_role;

create function public.request_account_deletion(owner_id uuid)
returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.accounts where id = owner_id for update;
  if not found then return false; end if;

  update public.accounts set status = 'deleting'
  where id = owner_id and status = 'active';
  insert into public.account_cleanup_jobs (account_id) values (owner_id)
  on conflict (account_id) do nothing;
  return true;
end;
$$;

revoke execute on function public.request_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.request_account_deletion(uuid) to service_role;
