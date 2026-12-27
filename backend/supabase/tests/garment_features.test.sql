begin;
select plan(14);
insert into auth.users(id) values ('75000000-0000-0000-0000-000000000001'),
  ('75000000-0000-0000-0000-000000000002');
insert into public.garments(account_id,id,name,category,color,subtype) values
  ('75000000-0000-0000-0000-000000000001','75000000-0000-0000-0000-000000000003','Kazak','top','blue','sweater');

set local role authenticated;
set local request.jwt.claim.sub = '75000000-0000-0000-0000-000000000002';
with changed as (update public.garments set features='{"fit":"slim"}'
  where id='75000000-0000-0000-0000-000000000003' returning id)
select is(count(*),0::bigint,'Başka hesap güncelleyemez') from changed;

set local request.jwt.claim.sub = '75000000-0000-0000-0000-000000000001';
select is((select features from public.garments),'{}'::jsonb,'Eski kayıtta boş özellikler');
select throws_ok(format('update public.garments set features=%L', invalid), '23514', null, invalid)
from unnest(array['{"seasons":["winter","winter"]}','{"seasons":["snow"]}',
  '{"pattern":"invalid"}','{"style":["sport"]}','{"extra":true}']) invalid;
select throws_ok($$update public.garments set category='accessory', subtype=null, features='{"fit":"slim"}'$$,
  '23514',null,'Aksesuar kalıp alamaz');
update public.garments set features='{"pattern":"solid"}';
reset role;
select is(public.take_outfit_ranking(account_id,'2',array[id])#>'{garments,0,features}',features,
  'Yeni sürümde sıralama ve dolap aynı') from public.garments where account_id=auth.uid();
set local role authenticated;
update public.garments set name='Mavi kazak';
select is((select features from public.garments),'{"pattern":"solid"}'::jsonb,'Eski istemci özellikleri korur');
update public.garments set features='{}';
select is((select features from public.garments),'{}'::jsonb,'Özellikler temizlendi');
reset role;
select is(public.take_outfit_ranking(account_id,'4',array[id])#>'{garments,0,features}',features,
  'Silme sonrası sıralama güncel') from public.garments where account_id=auth.uid();

insert into public.photo_drafts(account_id,id,uploaded,analysis_labels) values
  (auth.uid(),'75000000-0000-0000-0000-000000000004',true,
   '{"name":"Kazak","category":"top","color":"blue","subtype":null,"features":{"seasons":["winter","fall"]}}');
select is(public.confirm_photo(auth.uid(),'75000000-0000-0000-0000-000000000004',
  '{"name":"Yeni","category":"top","color":"blue","subtype":null}')->'features',
  '{"seasons":["winter","fall"]}'::jsonb,'Eski onay analiz özelliklerini korur');
delete from auth.users where id=auth.uid();
select is((select count(*) from public.garments where account_id=auth.uid()),0::bigint,'Hesapla birlikte silinir');
select * from finish();
rollback;
