begin;
select plan(20);

insert into auth.users (id) values
  ('19000000-0000-4000-8000-000000000001'), ('19000000-0000-4000-8000-000000000002');
insert into public.garments (account_id,id,name,category,color) values
  ('19000000-0000-4000-8000-000000000001','19000000-0000-4000-8000-000000000003','Üst','top','white'),
  ('19000000-0000-4000-8000-000000000001','19000000-0000-4000-8000-000000000004','Alt','bottom','blue'),
  ('19000000-0000-4000-8000-000000000001','19000000-0000-4000-8000-000000000005','Şal','accessory','red');

set local role authenticated;
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000002';
select is((select result from public.delete_garment('19000000-0000-4000-8000-000000000003','{}')),
  'missing', 'Başka hesap parçayı silemez');
select throws_ok('select * from public.photo_cleanup_jobs', '42501', null, 'İstemci kuyruğu okuyamaz');
select throws_ok('delete from public.photo_cleanup_jobs', '42501', null, 'İstemci işi silemez');

set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000001';
create temp table target as select id, photo_path from public.garments where name = 'Üst';
create temp table saved as select
  public.save_favorite('{19000000-0000-4000-8000-000000000003,19000000-0000-4000-8000-000000000004}') as first_id,
  public.save_favorite('{19000000-0000-4000-8000-000000000005}') as unrelated;
select is((select favorites from public.delete_garment((select id from target), null)),
  (select jsonb_build_array(jsonb_build_object('id', first_id, 'names', array['Üst','Alt'])) from saved),
  'Önizleme yalnızca etkilenen kombinleri gösterir');
select is((select result from public.delete_garment((select id from target), '{}')), 'changed',
  'Boş onay yeni favoriyi silemez');
select public.remove_favorite(first_id) from saved;
select is((select result from public.delete_garment((select id from target), array(select first_id from saved))),
  'changed', 'Son favori kalkınca boş liste de yeniden onay gerektirir');
create temp table added as select public.save_favorite(
  '{19000000-0000-4000-8000-000000000003,19000000-0000-4000-8000-000000000005}') as second_id;
select is((select favorites->0->>'id' from public.delete_garment((select id from target), array(select first_id from saved))),
  (select second_id::text from added), 'Sayı aynı kalsa bile güncel liste döner');
select is((select count(*) from public.garments), 3::bigint, 'Eski onay parçayı korur');
reset role;
select is_empty('select * from public.photo_cleanup_jobs where photo_path = (select photo_path from target)',
  'Eski onay iş oluşturmaz');
set local role authenticated;
select public.save_favorite('{19000000-0000-4000-8000-000000000003}');
create temp table confirmation as select array_agg(favorite_id order by favorite_id desc) as ids
  from public.favorite_items where garment_id = (select id from target);

-- Son adımda kuyruğa yazılamazsa önceki silmeler de geri alınmalı.
reset role;
insert into public.photo_cleanup_jobs (account_id, photo_path)
  select account_id, photo_path from public.garments where photo_path = (select photo_path from target);
set local role authenticated;
select throws_ok('select * from public.delete_garment((select id from target), (select ids from confirmation))',
  '23505', null, 'Kuyruk hatası işlemi durdurur');
select is((select count(*) from public.favorite_items where garment_id = (select id from target)), 2::bigint,
  'Hata sonrası parça ve iki favori bağlantısı korunur');
select is((select wardrobe_version from public.accounts), 3::bigint, 'Hata sonrası sürüm korunur');
reset role;
delete from public.photo_cleanup_jobs where photo_path = (select photo_path from target);
set local role authenticated;
select is((select result from public.delete_garment((select id from target), (select ids from confirmation))),
  'deleted', 'Güncel onay iki favoriyi kaldırır');
select results_eq('select id from public.favorites', 'select unrelated from saved', 'Bağımsız favori kalır');
select results_eq('select favorite_id from public.favorite_items', 'select unrelated from saved', 'Tüm bağlı satırlar silinir');
select is((select wardrobe_version from public.accounts), 4::bigint, 'Yalnız bir parça silinir');
select is((select result from public.delete_garment((select id from target),'{}')), 'missing', 'Tekrar silme etkisizdir');
reset role;
select results_eq($$select photo_path from public.photo_cleanup_jobs where account_id = '19000000-0000-4000-8000-000000000001'$$,
  'select photo_path from target', 'Sunucunun belirlediği yol yalnız bir kez kaydedilir');
set local role authenticated;
select is((select result from public.delete_garment('19000000-0000-4000-8000-000000000004','{}')), 'deleted',
  'Favorisi olmayan parça boş onayla silinir');
reset role;
update public.accounts set status = 'deleting' where id = '19000000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$select public.delete_garment('19000000-0000-4000-8000-000000000005','{}')$$,
  '42501', null, 'Etkin olmayan hesap parça silemez');
select * from finish();
rollback;
