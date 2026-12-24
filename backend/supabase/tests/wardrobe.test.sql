begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

select is((select wardrobe_version from public.accounts where id = '00000000-0000-0000-0000-000000000001'),
          0::bigint, 'Yeni hesabın sayacı sıfırdır');

insert into public.photo_drafts (account_id, id, photo_path, expires_at)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'a/draft.jpg', now() + interval '1 hour');

insert into public.garments (account_id, id, draft_id, photo_path, name, category, color)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', 'a/item.jpg', 'Elbise', 'one_piece', 'unknown');

insert into public.favorites (account_id, id)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004'), ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000006');

insert into public.favorite_items (account_id, favorite_id, garment_id)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000005');

-- Sunucu RLS'yi atlasa bile ilişkiler hesap sınırını geçemez.
select throws_ok($$
  insert into public.favorite_items (account_id, favorite_id, garment_id)
  values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005')
$$, '23503', null, 'Başka hesabın parçası eklenemez');

select throws_ok($$
  insert into public.favorite_items (account_id, favorite_id, garment_id)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005')
$$, '23503', null, 'Başka hesabın favorisi kullanılamaz');

select throws_ok($$
  insert into public.garments (account_id, draft_id, photo_path, name, category, color)
  values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'b/item.jpg', 'Gömlek', 'top', 'white')
$$, '23503', null, 'Başka hesabın taslağı kullanılamaz');

select throws_ok($$
  insert into public.garments (account_id, draft_id, photo_path, name, category, color)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003',
          'a/duplicate.jpg', 'Elbise', 'one_piece', 'unknown')
$$, '23505', null, 'Bir taslak iki parçaya bağlanamaz');

set local role anon;
select throws_ok('select * from public.garments', '42501', null, 'Oturumsuz istemci dolabı okuyamaz');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

select is((select wardrobe_version from public.accounts), 1::bigint, 'Ekleme sürümü artırır');
select is((select id from public.photo_drafts), '00000000-0000-0000-0000-000000000003'::uuid, 'Sahip taslağını görür');
select is((select id from public.favorites), '00000000-0000-0000-0000-000000000004'::uuid, 'Sahip yalnız kendi favorisini görür');
select is((select garment_id from public.favorite_items), '00000000-0000-0000-0000-000000000005'::uuid, 'Sahip favori bağlantısını görür');
select is((select name from public.garments), 'Elbise', 'Bilinmeyen renk ve boş türle kayıt okunur');

update public.garments set color = 'blue', subtype = 'dress';
select is((select color from public.garments), 'blue', 'Sahip rengi güncelleyebilir');
select is((select wardrobe_version from public.accounts), 2::bigint, 'Etiket değişikliği sürümü artırır');
select throws_ok($$update public.garments set category = 'other', subtype = null$$,
                 '23514', null, 'Geçersiz kategori reddedilir');
select throws_ok($$update public.garments set color = 'other'$$,
                 '23514', null, 'Geçersiz renk reddedilir');
select throws_ok($$update public.garments set subtype = 'shirt'$$,
                 '23514', null, 'Kategori dışındaki tür reddedilir');
savepoint custom_labels;
update public.garments set category = 'bottom', color = 'Kum Beji', subtype = 'Eşofman Altı';
select is((select color || ' ' || subtype from public.garments), 'Kum Beji Eşofman Altı', 'Özgün etiketler saklanır');
select throws_ok($$update public.garments set color = 'Bej ' $$,
                 '23514', null, 'Bozuk renk etiketi reddedilir');
rollback to custom_labels;
select throws_ok($$update public.accounts set wardrobe_version = 0$$,
                 '42501', null, 'İstemci sayacı değiştiremez');
select throws_ok($$update public.garments set photo_path = 'other.jpg'$$,
                 '42501', null, 'İstemci fotoğraf yolunu değiştiremez');
select throws_ok($$update public.garments set account_id = '00000000-0000-0000-0000-000000000002'$$,
                 '42501', null, 'İstemci sahipliği değiştiremez');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select is((select wardrobe_version from public.accounts), 0::bigint, 'Diğer hesap yalnız kendi sayacını görür');
select is_empty('select * from public.garments', 'Diğer hesap parçayı göremez');
select is_empty('select * from public.photo_drafts', 'Diğer hesap taslağı göremez');
select is_empty('select * from public.favorite_items', 'Diğer hesap bağlantıyı göremez');
update public.garments set name = 'Değişti';
select throws_ok('delete from public.favorites', '42501', null, 'İstemci doğrudan favori silemez');

reset role;
select is((select name from public.garments where id = '00000000-0000-0000-0000-000000000005'), 'Elbise', 'Diğer hesap parçayı değiştiremez');
update public.accounts set status = 'deleting' where id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is_empty('select * from public.garments', 'Silinen hesabın açık oturumu dolabı okuyamaz');

reset role;
delete from public.favorites where id = '00000000-0000-0000-0000-000000000004';
delete from public.garments where id = '00000000-0000-0000-0000-000000000005';
select is((select wardrobe_version from public.accounts where id = '00000000-0000-0000-0000-000000000001'),
          3::bigint, 'Parça silme sürümü artırır');

select * from finish();
rollback;
