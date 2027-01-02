begin;
select plan(18);

select has_table('private','full_access_coupons','cupons ficam no schema privado');
select has_table('private','business_full_access_grants','concessões ficam no schema privado');
select has_function('public','redeem_full_access_coupon',array['uuid','text'],'RPC de resgate existe');
select ok(not has_table_privilege('authenticated','private.full_access_coupons','SELECT'),'tenant não lê códigos de cupom');
select ok(not has_table_privilege('authenticated','private.business_full_access_grants','SELECT'),'tenant não lê tabela interna de concessões');
select ok(not has_function_privilege('anon','public.redeem_full_access_coupon(uuid,text)','EXECUTE'),'anon não resgata cupom');
select ok(has_function_privilege('authenticated','public.redeem_full_access_coupon(uuid,text)','EXECUTE'),'usuário autenticado pode resgatar via validação de papel');
select has_function('public','manage_full_access_coupons',array['text','uuid','uuid','text','text','integer','timestamp with time zone','boolean'],'RPC de administração existe');
select ok(not has_function_privilege('authenticated','public.manage_full_access_coupons(text,uuid,uuid,text,text,integer,timestamptz,boolean)','EXECUTE'),'tenant não chama RPC administrativa');

insert into auth.users(id,email,raw_user_meta_data) values
 ('c3000000-0000-4000-8000-000000000001','coupon-owner@example.test','{"full_name":"Coupon Owner"}'),
 ('c3000000-0000-4000-8000-000000000002','coupon-member@example.test','{"full_name":"Coupon Member"}');
insert into public.businesses(id,name,slug,created_by) values
 ('c3000000-0000-4000-8000-000000000010','Coupon Tenant','coupon-tenant','c3000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('c3000000-0000-4000-8000-000000000010','c3000000-0000-4000-8000-000000000001','owner'),
 ('c3000000-0000-4000-8000-000000000010','c3000000-0000-4000-8000-000000000002','member');

insert into private.full_access_coupons(id,code_hash,created_by,max_redemptions)
values ('c3000000-0000-4000-8000-000000000020', encode(public.digest('ZORVIA-TEST-30D','sha256'),'hex'),
        'c3000000-0000-4000-8000-000000000001', 1);

set local role authenticated;
select set_config('request.jwt.claim.sub','c3000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"c3000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
  $$select * from public.redeem_full_access_coupon('c3000000-0000-4000-8000-000000000010','zorvia-test-30d')$$,
  'owner resgata cupom'
);
reset role;
select ok((select expires_at - starts_at = interval '30 days' from private.business_full_access_grants where business_id='c3000000-0000-4000-8000-000000000010'),'concessão dura exatamente 30 dias');
set local role authenticated;
select ok(public.business_feature_enabled('c3000000-0000-4000-8000-000000000010','whatsapp_reminders'),'cupom libera lembretes Premium');
select ok(public.business_feature_enabled('c3000000-0000-4000-8000-000000000010','reactivation'),'cupom libera reativação Premium');
select ok(public.business_feature_enabled('c3000000-0000-4000-8000-000000000010','loyalty'),'cupom libera fidelidade');
select ok(public.business_feature_enabled('c3000000-0000-4000-8000-000000000010','appointments'),'cupom libera agenda');
select ok(public.business_feature_enabled('c3000000-0000-4000-8000-000000000010','public_qr'),'cupom libera QR público');
reset role;
select ok(not private.business_billing_write_blocked('c3000000-0000-4000-8000-000000000010'),'cupom neutraliza bloqueio de escrita por inadimplência');
set local role authenticated;

select set_config('request.jwt.claim.sub','c3000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"c3000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok(
  $$select * from public.redeem_full_access_coupon('c3000000-0000-4000-8000-000000000010','ZORVIA-TEST-30D')$$,
  '42501',null,'membro comum não resgata cupom'
);

rollback;
