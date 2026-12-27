begin;
select plan(16);
insert into auth.users (id) values
  ('53000000-0000-4000-8000-000000000001'),
  ('53000000-0000-4000-8000-000000000002');

set local role anon;
select throws_ok($$select public.get_style()$$, '42501', null, 'Anonim okuma reddedilir');
select throws_ok($$select public.set_style('sport')$$, '42501', null, 'Anonim yazma reddedilir');

set local role authenticated;
set local request.jwt.claims = '{"sub":"53000000-0000-4000-8000-000000000001","session_id":"53000000-0000-4000-8000-000000000011"}';
select is(public.get_style(), null::text, 'Yeni hesabın tercihi yok');
select public.set_style('simple');
select is(public.get_style(), 'simple', 'İlk tercih kaydedilir');
select public.set_style('classic');
select throws_ok($$select public.set_style('Classic')$$, '22023', null, 'Geçersiz stil reddedilir');

set local request.jwt.claims = '{"sub":"53000000-0000-4000-8000-000000000002","session_id":"53000000-0000-4000-8000-000000000021"}';
select is(public.get_style(), null::text, 'Başka hesap tercihi okuyamaz');
select public.set_style('sport');
select throws_ok($$select * from public.account_styles$$, '42501', null, 'Doğrudan okuma kapalı');
select throws_ok($$delete from public.account_styles$$, '42501', null, 'Doğrudan silme kapalı');

set local request.jwt.claims = '{"sub":"53000000-0000-4000-8000-000000000001","session_id":"53000000-0000-4000-8000-000000000012"}';
select is(public.get_style(), 'classic'::text, 'styleIsolation');
select public.set_style(null);
select is(public.get_style(), null::text, 'afterClear');
reset role;
select is_empty($$select from public.account_styles where account_id = '53000000-0000-4000-8000-000000000001'$$,
  'Sıfırlama satırı kaldırır');

set local role authenticated;
set local request.jwt.claims = '{"sub":"53000000-0000-4000-8000-000000000002"}';
select is(public.get_style(), 'sport', 'Sıfırlama diğer hesabı etkilemez');
reset role;
select public.request_account_deletion('53000000-0000-4000-8000-000000000002');
set local role authenticated;
select is(public.get_style(), null::text, 'Silinmekte olan hesap tercihi göremez');
select throws_ok($$select public.set_style('simple')$$, '42501', null, 'Silme sırasında güncelleme reddedilir');
select throws_ok($$select public.set_style(null)$$, '42501', null, 'Silme sırasında sıfırlama reddedilir');
reset role;
delete from auth.users where id = '53000000-0000-4000-8000-000000000002';
select is_empty($$select from public.account_styles where account_id = '53000000-0000-4000-8000-000000000002'$$,
  'Hesap silinince tercih de silinir');
select * from finish();
rollback;
