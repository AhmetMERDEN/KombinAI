begin;
select plan(10);
insert into auth.users (id) values ('14000000-0000-4000-8000-000000000001'),
  ('14000000-0000-4000-8000-000000000002');
insert into public.garments (account_id, id, name, category, color) values
  ('14000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-000000000003', 'Özel ad', 'one_piece', 'blue'),
  ('14000000-0000-4000-8000-000000000002', '14000000-0000-4000-8000-000000000004', 'Elbise', 'one_piece', 'red');

select ok(not has_function_privilege('authenticated', 'public.take_outfit_ranking(uuid,text,uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.take_outfit_ranking(uuid,text,uuid[])', 'execute'),
  'Yalnızca sunucu başka bir hesap adına sıralama başlatabilir');
select ok(not has_table_privilege('authenticated', 'public.outfit_ranking_limits', 'update'),
  'İstemci kotayı sıfırlayamaz');

set local role service_role;
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000001', '0',
  '{14000000-0000-4000-8000-000000000003}'), null::jsonb, 'Eski sürüm reddedilir');
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000001', '1',
  '{14000000-0000-4000-8000-000000000003,14000000-0000-4000-8000-000000000004}'),
  null::jsonb, 'Tek bir yabancı parça bile tüm isteği geçersiz kılar');

select is((select count(*) from generate_series(1, 41)
  where public.take_outfit_ranking('14000000-0000-4000-8000-000000000001', '1',
    '{14000000-0000-4000-8000-000000000003}')->>'status' = 'ready'), 40::bigint,
  'Yalnız geçerli istekler kota tüketir ve ilk 40 istek kabul edilir');
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000002', '1',
  '{14000000-0000-4000-8000-000000000004}')->'garments',
  '[{"id":"14000000-0000-4000-8000-000000000004","category":"one_piece","color":"red","subtype":null,"features":{}}]'::jsonb,
  'İkinci hesabın kotası bağımsızdır, yalnızca eşleme ve etiketler döner');
update public.outfit_ranking_limits set attempts[1] = now() - interval '61 minutes'
  where account_id = '14000000-0000-4000-8000-000000000001';
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000001', '1',
  '{14000000-0000-4000-8000-000000000003}')->>'status', 'ready', 'Süresi geçen hak geri gelir');
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000001', '1',
  '{14000000-0000-4000-8000-000000000003}')->>'status', 'rate_limited', 'Yalnızca bir hak açılır');
select ok(public.take_photo_analysis('14000000-0000-4000-8000-000000000001'), 'Analiz kotası ayrı tutulur');
update public.accounts set status = 'deleting' where id = '14000000-0000-4000-8000-000000000002';
select is(public.take_outfit_ranking('14000000-0000-4000-8000-000000000002', '1',
  '{14000000-0000-4000-8000-000000000004}'), null::jsonb, 'Kapatılan hesap sıralama başlatamaz');
select * from finish();
rollback;
