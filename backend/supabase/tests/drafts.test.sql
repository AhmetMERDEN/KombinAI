begin;
select plan(3);
insert into auth.users (id) values ('10000000-0000-4000-8000-000000000001');
insert into public.photo_drafts (account_id,id,created_at,expires_at)
values ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
        now() - interval '25 hours', now() - interval '1 hour');
select throws_ok($$
  insert into public.garments(account_id,draft_id,name,category,color)
  values ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Test','top','black')
$$,'23503',null,'Süresi geçen taslak kaydedilemez');
select ok(not has_function_privilege('authenticated',
  'public.photo_intake(uuid,uuid,text,text)', 'execute'), 'Mobil istemci sunucu işlemini çağıramaz');
select ok(not has_function_privilege('anon',
  'public.photo_intake(uuid,uuid,text,text)', 'execute'), 'Anonim erişim engellenir');
select * from finish();
rollback;
