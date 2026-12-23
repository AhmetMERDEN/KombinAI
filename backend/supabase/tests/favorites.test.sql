begin;
select plan(11);
insert into auth.users (id) values ('17000000-0000-4000-8000-000000000001'), ('17000000-0000-4000-8000-000000000002');
insert into public.garments (account_id,id,name,category,color) values
  ('17000000-0000-4000-8000-000000000001','17000000-0000-4000-8000-000000000003','Üst','top','white'),
  ('17000000-0000-4000-8000-000000000001','17000000-0000-4000-8000-000000000004','Alt','bottom','blue'),
  ('17000000-0000-4000-8000-000000000002','17000000-0000-4000-8000-000000000005','Üst','top','red');

set local role authenticated;
set local request.jwt.claim.sub = '17000000-0000-4000-8000-000000000001';
select throws_ok($$select public.save_favorite('{}')$$, '22023', null, 'Boş kombin reddedilir');
select throws_ok($$select public.save_favorite('{17000000-0000-4000-8000-000000000003,17000000-0000-4000-8000-000000000003}')$$, '22023', null, 'Tekrarlı kimlik reddedilir');
select throws_ok($$select public.save_favorite('{17000000-0000-4000-8000-000000000003,17000000-0000-4000-8000-000000000005}')$$, '22023', null, 'Yabancı parça reddedilir');
select is_empty('select * from public.favorites', 'Hatalı istek kayıt bırakmaz');

create temp table saved as select public.save_favorite('{17000000-0000-4000-8000-000000000004,17000000-0000-4000-8000-000000000003}') as id;
select is(public.save_favorite('{17000000-0000-4000-8000-000000000003,17000000-0000-4000-8000-000000000004}'), (select id from saved), 'Sıra değişince aynı favori döner');
select is((select count(*) from public.favorite_items), 2::bigint, 'İki bağlantı var');
update public.garments set name = 'Yeni' where id = '17000000-0000-4000-8000-000000000003';
select is((select garments->0->>'name' from public.list_favorites()), 'Yeni', 'Güncel ad');
select is((select garments->0->>'photo_path' from public.list_favorites()),
  (select photo_path from public.garments where id = '17000000-0000-4000-8000-000000000003'), 'Güncel fotoğraf');
set local request.jwt.claim.sub = '17000000-0000-4000-8000-000000000002';
select is_empty('select * from public.list_favorites()', 'Diğer hesap göremez');
select public.remove_favorite(id) from saved;
set local request.jwt.claim.sub = '17000000-0000-4000-8000-000000000001';
select is((select count(*) from public.favorites), 1::bigint, 'Diğer hesap silemez');
select public.remove_favorite(id) from saved;
select ok(not exists (select from public.favorites) and not exists (select from public.favorite_items)
  and (select count(*) from public.garments) = 2, 'Yalnız favori ve bağlantıları silinir');
select * from finish();
rollback;
