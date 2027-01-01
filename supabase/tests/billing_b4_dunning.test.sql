begin;
select plan(17);

select has_column('public','business_subscriptions','grace_period_days','assinatura possui tolerância configurável');
select is((select column_default from information_schema.columns where table_schema='public' and table_name='business_subscriptions' and column_name='grace_period_days'),'7','tolerância padrão de sete dias');
select ok((select relrowsecurity from pg_class where oid='public.internal_notifications'::regclass),'RLS permanece habilitado nas notificações');
select has_trigger('public','appointments','appointments_billing_grace_guard','operações de agenda possuem bloqueio gracioso no banco');
select has_trigger('public','walk_in_queue','walk_in_queue_billing_grace_guard','fila pública respeita bloqueio gracioso');
select has_trigger('public','appointment_reminder_queue','appointment_reminder_queue_billing_grace_guard','fila de lembretes premium respeita bloqueio gracioso');
select ok(has_table_privilege('service_role','public.internal_notifications','SELECT,INSERT,UPDATE'),'service_role pode emitir avisos internos');
select ok(not has_table_privilege('authenticated','public.internal_notifications','INSERT'),'cliente não cria avisos de cobrança');

insert into auth.users(id,email,raw_user_meta_data) values
 ('b4000000-0000-4000-8000-000000000001','b4-owner-a@example.test','{"full_name":"B4 Owner A"}'),
 ('b4000000-0000-4000-8000-000000000002','b4-owner-b@example.test','{"full_name":"B4 Owner B"}');
insert into public.businesses(id,name,slug,created_by) values
 ('b4000000-0000-4000-8000-000000000010','B4 Tenant A','b4-tenant-a','b4000000-0000-4000-8000-000000000001'),
 ('b4000000-0000-4000-8000-000000000011','B4 Tenant B','b4-tenant-b','b4000000-0000-4000-8000-000000000002');
insert into public.business_members(business_id,user_id,role) values
 ('b4000000-0000-4000-8000-000000000010','b4000000-0000-4000-8000-000000000001','owner'),
 ('b4000000-0000-4000-8000-000000000011','b4000000-0000-4000-8000-000000000002','owner');
insert into public.business_subscriptions(
 business_id,plan_code,status,amount_cents,currency,billing_interval,
 current_period_starts_at,current_period_ends_at,past_due_since,grace_period_days,provider,created_by
) values
 ('b4000000-0000-4000-8000-000000000010','premium','past_due',14990,'BRL','month',
  now()-interval '1 month',now()+interval '1 month',now()-interval '6 days',7,'asaas','b4000000-0000-4000-8000-000000000001'),
 ('b4000000-0000-4000-8000-000000000011','premium','past_due',14990,'BRL','month',
  now()-interval '1 month',now()+interval '1 month',now()-interval '8 days',7,'asaas','b4000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub','b4000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"b4000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select ok(public.business_feature_enabled('b4000000-0000-4000-8000-000000000010','whatsapp_reminders'),'premium segue liberado dentro dos sete dias');
select throws_ok(
 'select public.business_feature_enabled(''b4000000-0000-4000-8000-000000000011'',''whatsapp_reminders'')',
 '42501',null,'isolamento impede consultar entitlement de outro tenant'
);
select set_config('request.jwt.claim.sub','b4000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"b4000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select ok(not public.business_feature_enabled('b4000000-0000-4000-8000-000000000011','whatsapp_reminders'),'premium bloqueado após sete dias para o próprio tenant');
reset role;
select ok(not private.business_has_feature('b4000000-0000-4000-8000-000000000011','whatsapp_reminders'),'predicado interno também bloqueia tenant fora da tolerância');
select is((select status from public.business_subscriptions where business_id='b4000000-0000-4000-8000-000000000010'),'past_due','estado past_due preservado durante tolerância');
select is((select count(*)::integer from public.business_subscriptions),2,'nenhuma assinatura de tenant foi apagada');
select ok(private.business_billing_write_blocked('b4000000-0000-4000-8000-000000000011'),'escrita premium bloqueada após tolerância');
select ok(not private.business_billing_write_blocked('b4000000-0000-4000-8000-000000000010'),'escrita premium liberada dentro da tolerância');
select ok(not private.business_billing_write_blocked('b4000000-0000-4000-8000-000000000099'),'tenant sem assinatura não é bloqueado');
select * from finish();
rollback;
