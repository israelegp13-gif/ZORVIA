begin;
select plan(10);
select has_table('public','billing_webhook_events','inbox de webhook existe');
select has_column('public','billing_webhook_events','event_id','id do evento persistido');
select has_index('public','billing_webhook_events','billing_webhook_events_pkey','idempotência por chave primária');
select ok((select relrowsecurity from pg_class where oid='public.billing_webhook_events'::regclass),'RLS habilitado');
select ok(has_table_privilege('service_role','public.billing_webhook_events','INSERT'),'service_role pode persistir eventos');
select ok(has_table_privilege('service_role','public.billing_checkout_sessions','UPDATE'),'service_role pode atualizar sessões');
select ok(has_table_privilege('service_role','public.business_subscriptions','INSERT,UPDATE'),'service_role pode ativar e atualizar assinaturas');
select ok(not has_table_privilege('authenticated','public.billing_webhook_events','SELECT'),'usuários autenticados não leem inbox de webhook');
insert into public.billing_webhook_events(event_id,event_type) values ('b3-idempotency-test','PAYMENT_CONFIRMED');
select throws_ok(
  $sql$insert into public.billing_webhook_events(event_id,event_type) values ('b3-idempotency-test','PAYMENT_CONFIRMED')$sql$,
  '23505', null, 'reenvio do mesmo event_id é bloqueado pela chave única'
);
select * from finish();
rollback;
