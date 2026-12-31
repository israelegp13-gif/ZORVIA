begin;
select plan(14);
select has_table('public','billing_webhook_events','inbox de webhook existe');
select has_column('public','billing_webhook_events','event_id','id do evento persistido');
select has_index('public','billing_webhook_events','billing_webhook_events_pkey','idempotência por chave primária');
select ok((select relrowsecurity from pg_class where oid='public.billing_webhook_events'::regclass),'RLS habilitado');
select ok((select pg_get_constraintdef(oid) like '%refunded%' from pg_constraint where conrelid='public.billing_checkout_sessions'::regclass and conname='billing_checkout_sessions_status_check'),'sessão admite status de estorno');
select ok(has_table_privilege('service_role','public.billing_webhook_events','SELECT,INSERT,UPDATE'),'service_role pode persistir eventos');
select ok(has_table_privilege('service_role','public.billing_checkout_sessions','SELECT,INSERT,UPDATE'),'service_role pode atualizar sessões');
select ok(has_table_privilege('service_role','public.business_subscriptions','SELECT,INSERT,UPDATE'),'service_role pode ler, ativar e atualizar assinaturas');
select ok(has_table_privilege('service_role','public.subscription_plans','SELECT'),'service_role pode ler o catálogo');
select ok(has_table_privilege('service_role','public.businesses','SELECT'),'service_role pode resolver o tenant');
select ok(has_function_privilege('service_role','public.billing_store_tax_id(uuid,text)','EXECUTE'),'service_role pode chamar o cofre de documento do checkout');
select ok(not has_table_privilege('service_role','private.billing_customer_tax_ids','SELECT'),'service_role não lê diretamente documentos cifrados');
select ok(not has_table_privilege('authenticated','public.billing_webhook_events','SELECT'),'usuários autenticados não leem inbox de webhook');
insert into public.billing_webhook_events(event_id,event_type) values ('b3-idempotency-test','PAYMENT_CONFIRMED');
select throws_ok(
  $sql$insert into public.billing_webhook_events(event_id,event_type) values ('b3-idempotency-test','PAYMENT_CONFIRMED')$sql$,
  '23505', null, 'reenvio do mesmo event_id é bloqueado pela chave única'
);
select * from finish();
rollback;
