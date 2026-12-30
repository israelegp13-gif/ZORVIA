begin;
select plan(48);

select has_table('public','subscription_plans','catálogo de planos existe');
select has_table('public','business_subscriptions','assinaturas por estabelecimento existem');
select ok((select relrowsecurity from pg_class where oid='public.subscription_plans'::regclass),'RLS ativo no catálogo');
select ok((select relrowsecurity from pg_class where oid='public.business_subscriptions'::regclass),'RLS ativo nas assinaturas');
select ok(not has_table_privilege('anon','public.subscription_plans','SELECT'),'anon não lê catálogo');
select ok(not has_table_privilege('anon','public.business_subscriptions','SELECT'),'anon não lê assinaturas');
select ok(has_table_privilege('authenticated','public.subscription_plans','SELECT'),'usuário autenticado lê catálogo');
select ok(has_table_privilege('authenticated','public.business_subscriptions','SELECT'),'usuário autenticado tem grant de leitura sujeito a RLS');
select ok(not has_table_privilege('authenticated','public.business_subscriptions','INSERT'),'cliente não insere assinatura diretamente');
select ok(not has_table_privilege('authenticated','public.business_subscriptions','UPDATE'),'cliente não altera assinatura diretamente');
select ok(not has_table_privilege('authenticated','public.business_subscriptions','DELETE'),'cliente não exclui assinatura diretamente');
select ok(not has_table_privilege('authenticated','public.subscription_plans','INSERT'),'cliente não altera catálogo');
select has_function('public','start_business_trial',array['uuid','text'],'RPC inicia trial');
select has_function('public','business_feature_enabled',array['uuid','text'],'RPC consulta entitlement no servidor');
select ok(not has_function_privilege('anon','public.start_business_trial(uuid,text)','EXECUTE'),'anon não inicia trial');
select ok(has_function_privilege('authenticated','public.start_business_trial(uuid,text)','EXECUTE'),'authenticated pode solicitar trial com validação owner');
select is((select amount_cents from public.subscription_plans where code='essencial'),4990,'preço Essencial em centavos');
select is((select amount_cents from public.subscription_plans where code='profissional'),9990,'preço Profissional em centavos');
select is((select amount_cents from public.subscription_plans where code='premium'),14990,'preço Premium em centavos');
select is((select trial_days::integer from public.subscription_plans where code='premium'),14,'trial de 14 dias');
select ok((select features @> '{"loyalty":true}'::jsonb from public.subscription_plans where code='essencial'),'Essencial inclui fidelidade');
select ok((select features @> '{"appointments":true,"public_qr":true}'::jsonb from public.subscription_plans where code='profissional'),'Profissional inclui agenda e QR');
select ok((select features @> '{"whatsapp_reminders":true,"reactivation":true}'::jsonb from public.subscription_plans where code='premium'),'Premium reserva lembretes e reativação');

insert into auth.users(id,email,raw_user_meta_data) values
 ('b1000000-0000-4000-8000-000000000001','billing-owner-a@example.test','{"full_name":"Billing Owner A"}'),
 ('b1000000-0000-4000-8000-000000000002','billing-owner-b@example.test','{"full_name":"Billing Owner B"}'),
 ('b1000000-0000-4000-8000-000000000003','billing-member-a@example.test','{"full_name":"Billing Member A"}');
insert into public.businesses(id,name,slug,created_by) values
 ('b1000000-0000-4000-8000-000000000010','Billing Tenant A','billing-tenant-a','b1000000-0000-4000-8000-000000000001'),
 ('b1000000-0000-4000-8000-000000000011','Billing Tenant B','billing-tenant-b','b1000000-0000-4000-8000-000000000002');
insert into public.business_members(business_id,user_id,role) values
 ('b1000000-0000-4000-8000-000000000010','b1000000-0000-4000-8000-000000000001','owner'),
 ('b1000000-0000-4000-8000-000000000010','b1000000-0000-4000-8000-000000000003','member'),
 ('b1000000-0000-4000-8000-000000000011','b1000000-0000-4000-8000-000000000002','owner');

set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
 $$select public.start_business_trial('b1000000-0000-4000-8000-000000000010','profissional')$$,
 'owner inicia trial sem cartão'
);
select is((select count(*)::integer from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010' and status='trial'),1,'um trial criado para o tenant');
select is((select amount_cents from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),9990,'assinatura preserva snapshot do preço');
select ok((select trial_ends_at-trial_started_at=interval '14 days' from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),'trial dura exatamente 14 dias');
select ok(public.business_feature_enabled('b1000000-0000-4000-8000-000000000010','loyalty'),'Profissional no trial libera fidelidade');
select ok(public.business_feature_enabled('b1000000-0000-4000-8000-000000000010','appointments'),'Profissional no trial libera agenda');
select ok(public.business_feature_enabled('b1000000-0000-4000-8000-000000000010','public_qr'),'Profissional no trial libera QR');
select ok(not public.business_feature_enabled('b1000000-0000-4000-8000-000000000010','whatsapp_reminders'),'Profissional não libera lembretes Premium');
select is((select count(*)::integer from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000011'),0,'assinatura de outro tenant não é criada automaticamente');
select is((select count(*)::integer from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000011'),0,'owner A não vê assinatura do tenant B via RLS');
select throws_ok(
 $$select public.start_business_trial('b1000000-0000-4000-8000-000000000010','essencial')$$,
 'P0001',null,'não permite segundo trial ou troca de plano para ganhar trial'
);

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"b1000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
 $$select public.start_business_trial('b1000000-0000-4000-8000-000000000010','premium')$$,
 '42501',null,'membro comum não inicia trial'
);
select is((select count(*)::integer from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),0,'membro não enxerga assinatura por RLS');

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"b1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.start_business_trial('b1000000-0000-4000-8000-000000000011','essencial')$$,
 'owner do tenant B inicia trial próprio'
);
select ok(public.business_feature_enabled('b1000000-0000-4000-8000-000000000011','loyalty'),'Essencial libera fidelidade');
select ok(not public.business_feature_enabled('b1000000-0000-4000-8000-000000000011','appointments'),'Essencial não libera agenda');
select ok(not public.business_feature_enabled('b1000000-0000-4000-8000-000000000011','public_qr'),'Essencial não libera QR');
select ok(not public.business_feature_enabled('b1000000-0000-4000-8000-000000000011','reactivation'),'Essencial não libera reativação');
select throws_ok(
 $$select public.business_feature_enabled('b1000000-0000-4000-8000-000000000010','loyalty')$$,
 '42501',null,'owner B não consulta entitlement do tenant A'
);

reset role;
select is((select count(*)::integer from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),1,'assinatura do owner permanece intacta após tentativa do membro');
update public.business_subscriptions
set status='active',
    current_period_starts_at=now(),current_period_ends_at=now()+interval '1 month'
where business_id='b1000000-0000-4000-8000-000000000010';
select is((select status from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),'active','transição para ativa aceita');
update public.business_subscriptions
set status='past_due',past_due_since=now()
where business_id='b1000000-0000-4000-8000-000000000010';
select is((select status from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),'past_due','estado inadimplente aceito');
update public.business_subscriptions
set status='canceled',canceled_at=now()
where business_id='b1000000-0000-4000-8000-000000000010';
select is((select status from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),'canceled','estado cancelado aceito');
select ok((select trial_started_at is not null and trial_ends_at is not null from public.business_subscriptions where business_id='b1000000-0000-4000-8000-000000000010'),'histórico de trial permanece após conversão para assinatura paga');

select throws_ok(
 'delete from public.businesses where id=''b1000000-0000-4000-8000-000000000010''',
 '23503',null,'estabelecimento com histórico de assinatura não pode ser apagado em cascata'
);

select * from finish();
rollback;
