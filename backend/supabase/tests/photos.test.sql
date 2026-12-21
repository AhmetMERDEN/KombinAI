begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select is((select public from storage.buckets where id = 'wardrobe-photos'),
          false, 'Fotoğraf alanı özeldir');

insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001');
set local role service_role;

insert into public.photo_drafts (account_id, id, photo_path, expires_at)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
        'client/input.jpg', now() + interval '1 hour');

select matches((select photo_path from public.photo_drafts where id = '00000000-0000-0000-0000-000000000002'),
               '^00000000-0000-0000-0000-000000000001/[0-9a-f-]{36}\.jpg$',
               'Sunucu taslak için hesap altında yeni yol üretir');

insert into public.garments (account_id, id, draft_id, photo_path, name, category, color)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-000000000002', 'client/other.jpg', 'Gömlek', 'top', 'white'),
       ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004',
        null, 'client/input.jpg', 'Kazak', 'top', 'blue');

select is((select photo_path from public.garments where id = '00000000-0000-0000-0000-000000000003'),
          (select photo_path from public.photo_drafts where id = '00000000-0000-0000-0000-000000000002'),
          'Onaylanan parça taslağın dosyasını kullanır');
select matches((select photo_path from public.garments where id = '00000000-0000-0000-0000-000000000004'),
               '^00000000-0000-0000-0000-000000000001/[0-9a-f-]{36}\.jpg$',
               'Taslağı olmayan parçanın yolunu da sunucu üretir');
select is((select count(distinct photo_path) from public.garments
           where account_id = '00000000-0000-0000-0000-000000000001'),
          2::bigint, 'Aynı hesaptaki farklı fotoğraflar çakışmaz');

reset role;
select * from finish();
rollback;
