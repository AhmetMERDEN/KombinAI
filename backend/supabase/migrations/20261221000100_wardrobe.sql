create table public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'deleting')),
  wardrobe_version bigint not null default 0 check (wardrobe_version >= 0)
);

create function public.create_account()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.accounts (id) values (new.id);
  return new;
end;
$$;

revoke execute on function public.create_account() from public, anon, authenticated;
create trigger create_account_after_signup
  after insert on auth.users
  for each row execute function public.create_account();

-- Migration öncesinde Auth üzerinden kaydolmuş kullanıcılar.
insert into public.accounts (id) select id from auth.users on conflict do nothing;

create table public.photo_drafts (
  account_id uuid not null references public.accounts (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  photo_path text not null check (btrim(photo_path) <> ''),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  primary key (account_id, id)
);

create table public.garments (
  account_id uuid not null references public.accounts (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  draft_id uuid,
  photo_path text not null check (btrim(photo_path) <> ''),
  name text not null check (btrim(name) <> ''),
  category text not null check (category in (
    'top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory'
  )),
  color text not null check (color in (
    'black', 'white', 'gray', 'beige', 'brown', 'blue', 'green',
    'red', 'orange', 'yellow', 'purple', 'pink', 'multicolor', 'unknown'
  )),
  subtype text,
  updated_at timestamptz not null default now(),
  primary key (account_id, id),
  unique (account_id, draft_id),
  foreign key (account_id, draft_id) references public.photo_drafts (account_id, id)
    on delete set null (draft_id),
  constraint valid_subtype check (subtype is null or
    (category = 'top' and subtype in ('tshirt', 'shirt', 'blouse', 'sweater', 'hoodie')) or
    (category = 'bottom' and subtype in ('trousers', 'jeans', 'shorts', 'skirt')) or
    (category = 'one_piece' and subtype in ('dress', 'jumpsuit')) or
    (category = 'outerwear' and subtype in ('jacket', 'coat', 'trench_coat')) or
    (category = 'footwear' and subtype in ('sneakers', 'boots', 'sandals', 'heels')) or
    (category = 'accessory' and subtype in ('bag', 'belt', 'jewelry', 'hat', 'scarf'))
  )
);

create table public.favorites (
  account_id uuid not null references public.accounts (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  primary key (account_id, id)
);

create table public.favorite_items (
  account_id uuid not null,
  favorite_id uuid not null,
  garment_id uuid not null,
  primary key (account_id, favorite_id, garment_id),
  foreign key (account_id, favorite_id) references public.favorites (account_id, id)
    on delete cascade,
  foreign key (account_id, garment_id) references public.garments (account_id, id)
);

create index favorite_items_by_garment on public.favorite_items (account_id, garment_id);

-- Sadece gerçekleşen satır değişiklikleri sayılır. Eşzamanlı artışlar kaybolmaz.
create function public.bump_wardrobe_version()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.accounts
  set wardrobe_version = wardrobe_version + 1
  where id = old.account_id or id = new.account_id;
  return null;
end;
$$;

revoke execute on function public.bump_wardrobe_version() from public, anon, authenticated;
create trigger garment_changed
  after insert or update or delete on public.garments
  for each row execute function public.bump_wardrobe_version();

create function public.touch_garment()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create trigger garment_updated
  before update on public.garments
  for each row execute function public.touch_garment();

alter table public.accounts enable row level security;
alter table public.garments enable row level security;
alter table public.photo_drafts enable row level security;
alter table public.favorites enable row level security;
alter table public.favorite_items enable row level security;

revoke all on public.accounts, public.garments, public.photo_drafts,
  public.favorites, public.favorite_items from public, anon, authenticated;
grant select on public.accounts, public.garments, public.photo_drafts,
  public.favorites, public.favorite_items to authenticated;
grant update (name, category, color, subtype) on public.garments to authenticated;
grant select, insert, update, delete on public.accounts, public.garments, public.photo_drafts,
  public.favorites, public.favorite_items to service_role;

create policy read_active_account on public.accounts for select to authenticated
  using (id = (select auth.uid()) and status = 'active');

-- accounts tablosunun politikası yalnızca oturumun aktif hesabını döndürür.
create policy read_garments on public.garments for select to authenticated
  using (account_id = (select id from public.accounts));

create policy edit_labels on public.garments for update to authenticated
  using (account_id = (select id from public.accounts))
  with check (account_id = (select id from public.accounts));

create policy read_drafts on public.photo_drafts for select to authenticated
  using (account_id = (select id from public.accounts));

create policy read_favorites on public.favorites for select to authenticated
  using (account_id = (select id from public.accounts));

create policy read_favorite_items on public.favorite_items for select to authenticated
  using (account_id = (select id from public.accounts));
