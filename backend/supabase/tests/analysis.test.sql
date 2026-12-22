begin;
select plan(6);
insert into auth.users (id) values ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

select ok(not has_function_privilege('authenticated', 'public.take_photo_analysis(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.take_photo_analysis(uuid)', 'execute'),
  'Yalnızca sunucu kota tüketebilir');
select ok(not has_table_privilege('authenticated', 'public.photo_analysis_limits', 'update'),
  'İstemci kotayı sıfırlayamaz');
set local role service_role;
select is((select count(*) from generate_series(1, 21)
  where public.take_photo_analysis('10000000-0000-4000-8000-000000000001')), 20::bigint,
  'Bir hesap saatte en fazla 20 analiz başlatır');
select ok(public.take_photo_analysis('10000000-0000-4000-8000-000000000002'),
  'İkinci hesap kotayı paylaşmaz');
update public.photo_analysis_limits set attempts[1] = now() - interval '61 minutes'
where account_id = '10000000-0000-4000-8000-000000000001';
select ok(public.take_photo_analysis('10000000-0000-4000-8000-000000000001'),
  'Bir saat geçince yeni hak açılır');
select ok(not public.take_photo_analysis('10000000-0000-4000-8000-000000000001'),
  'Yalnızca süresi geçen deneme düşer');
select * from finish();
rollback;
