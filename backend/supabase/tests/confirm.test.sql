begin;
select plan(10);
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001');
select ok(not has_function_privilege('authenticated', 'public.confirm_photo(uuid,uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.confirm_photo(uuid,uuid,jsonb)', 'execute'),
  'Onayı yalnızca sunucu başlatır');
select ok(not has_function_privilege('authenticated', 'public.record_photo_analysis(uuid,uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.record_photo_analysis(uuid,uuid,jsonb)', 'execute'),
  'Analiz sonucunu yalnızca sunucu yazar');
set local role service_role;
insert into public.photo_drafts(account_id,id,uploaded) values
  ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',true);
select ok(public.record_photo_analysis(account_id,id,null),'Belirsiz analiz kayda izin vermez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select ok(public.confirm_photo(account_id,id,'{"name":"Ceket","category":"outerwear","color":"blue","subtype":"jacket"}')
  is null,'Düzeltme, eksik analizin yerine geçemez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select ok(public.record_photo_analysis(account_id,id,'{"name":"Kazak","category":"top","color":"unknown","subtype":null}'),
  'Hazır etiketler saklanır') from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select ok(not public.record_photo_analysis(account_id,id,null),'Geç gelen başarısız analiz hazır kartı silmez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select ok(not public.record_photo_analysis(account_id,id,'{"name":"Ceket","category":"outerwear","color":"blue","subtype":"jacket"}'),
  'Geç gelen başka analiz hazır kartı değiştirmez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select is(public.confirm_photo(account_id,id,'{"name":"Ceket","category":"outerwear","color":"blue","subtype":"jacket"}')
  ->>'subtype','jacket','Düzeltme ilk onayda uygulanır')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select ok(not public.record_photo_analysis(account_id,id,null),'Geciken analiz onayı değiştiremez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
update public.accounts set status='deleting' where id='10000000-0000-4000-8000-000000000001';
select ok(public.confirm_photo(account_id,id,null) is null,'Kapanan hesap kayda erişemez')
  from public.photo_drafts where id='10000000-0000-4000-8000-000000000002';
select * from finish();
rollback;
