begin;
select plan(26);

select has_column('public','digital_envelopes','opened_at','envelopes persistem a data de abertura');
select has_column('public','customer_visits','payment_status','visitas possuem status explícito de pagamento');
select has_column('public','customer_visits','paid_at','pagamento confirmado possui data');
select has_function('public','get_digital_envelope_campaign_results',array['uuid','uuid','date','date'],'RPC de resultados do Laço Digital existe');
select has_function('public','set_customer_visit_payment_status',array['uuid','uuid','text'],'RPC de confirmação de pagamento existe');
select ok(not has_function_privilege('anon','public.get_digital_envelope_campaign_results(uuid,uuid,date,date)','EXECUTE'),'anon não consulta métricas do tenant');
select ok(not has_function_privilege('anon','public.set_customer_visit_payment_status(uuid,uuid,text)','EXECUTE'),'anon não altera pagamento');

insert into auth.users(id,email,raw_user_meta_data) values
 ('e4400000-0000-4000-8000-000000000001','e4-owner@example.test','{"full_name":"E4 Owner"}');
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('e4400000-0000-4000-8000-000000000010','E4 Results Tenant','e4-results-tenant','e4400000-0000-4000-8000-000000000001','UTC'),
 ('e4400000-0000-4000-8000-000000000011','E4 Other Tenant','e4-other-tenant','e4400000-0000-4000-8000-000000000001','UTC');
insert into public.business_members(business_id,user_id,role) values
 ('e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000001','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000010','Serviço E4',30,100,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('e4400000-0000-4000-8000-000000000031','e4400000-0000-4000-8000-000000000010','Profissional E4',true);
insert into public.digital_envelope_campaigns(id,business_id,name,starts_on,ends_on,quantity_total,customer_gift,friend_gift,status,created_by,activated_at) values
 ('e4400000-0000-4000-8000-000000000041','e4400000-0000-4000-8000-000000000010','Campanha E4',current_date-2,current_date+7,4,'Mimo cliente E4','Mimo amiga E4','active','e4400000-0000-4000-8000-000000000001',now());
insert into public.digital_envelope_campaign_services(business_id,campaign_id,service_id) values
 ('e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041','e4400000-0000-4000-8000-000000000021');
insert into public.customers(id,business_id,full_name,phone,communication_consent) values
 ('e4400000-0000-4000-8000-000000000061','e4400000-0000-4000-8000-000000000010','Cliente E4 A','5561999990041',false),
 ('e4400000-0000-4000-8000-000000000062','e4400000-0000-4000-8000-000000000010','Amiga E4 nova','5561999990042',false),
 ('e4400000-0000-4000-8000-000000000063','e4400000-0000-4000-8000-000000000010','Cliente E4 pendente','5561999990043',false),
 ('e4400000-0000-4000-8000-000000000064','e4400000-0000-4000-8000-000000000010','Cliente E4 estornada','5561999990044',false),
 ('e4400000-0000-4000-8000-000000000065','e4400000-0000-4000-8000-000000000010','Cliente E4 agendamento','5561999990045',false);

insert into public.appointments(
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,status,source,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot,public_reference,public_idempotency_key
) values
 ('e4400000-0000-4000-8000-000000000071','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000061','e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000031',now()-interval '1 day',now()-interval '1 day'+interval '30 minutes','completed','public_qr','Serviço E4',30,100,'Profissional E4','e4400000-0000-4000-8000-000000000081','E4-PAID-CUSTOMER-APPT-01'),
 ('e4400000-0000-4000-8000-000000000072','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000062','e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000031',now()-interval '1 day',now()-interval '1 day'+interval '30 minutes','completed','public_qr','Serviço E4',30,50,'Profissional E4','e4400000-0000-4000-8000-000000000082','E4-PAID-FRIEND-APPT-02'),
 ('e4400000-0000-4000-8000-000000000073','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000063','e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000031',now()-interval '1 day',now()-interval '1 day'+interval '30 minutes','completed','public_qr','Serviço E4',30,25,'Profissional E4','e4400000-0000-4000-8000-000000000083','E4-PENDING-APPT-03'),
 ('e4400000-0000-4000-8000-000000000074','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000064','e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000031',now()-interval '1 day',now()-interval '1 day'+interval '30 minutes','completed','public_qr','Serviço E4',30,500,'Profissional E4','e4400000-0000-4000-8000-000000000084','E4-REVERSED-APPT-04'),
 ('e4400000-0000-4000-8000-000000000075','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000065','e4400000-0000-4000-8000-000000000021','e4400000-0000-4000-8000-000000000031',now(),now()+interval '30 minutes','confirmed','public_qr','Serviço E4',30,100,'Profissional E4','e4400000-0000-4000-8000-000000000085','E4-BOOKING-ONLY-05');

insert into public.customer_visits(
 id,business_id,customer_id,service_name,professional_name,occurred_at,amount,created_by,source_appointment_id,payment_status,reversed_at,reversed_by,reversal_reason
) values
 ('e4400000-0000-4000-8000-000000000091','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000061','Serviço E4','Profissional E4',now()-interval '1 day',100,'e4400000-0000-4000-8000-000000000001','e4400000-0000-4000-8000-000000000071','paid',null,null,null),
 ('e4400000-0000-4000-8000-000000000092','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000062','Serviço E4','Profissional E4',now()-interval '1 day',50,'e4400000-0000-4000-8000-000000000001','e4400000-0000-4000-8000-000000000072','paid',null,null,null),
 ('e4400000-0000-4000-8000-000000000093','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000063','Serviço E4','Profissional E4',now()-interval '1 day',25,'e4400000-0000-4000-8000-000000000001','e4400000-0000-4000-8000-000000000073','pending',null,null,null),
 ('e4400000-0000-4000-8000-000000000094','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000064','Serviço E4','Profissional E4',now()-interval '1 day',500,'e4400000-0000-4000-8000-000000000001','e4400000-0000-4000-8000-000000000074','paid',now(),'e4400000-0000-4000-8000-000000000001','Estorno sintético E4');

insert into public.digital_envelopes(id,business_id,campaign_id,envelope_number,token_hash,status,claimed_customer_id,reserved_appointment_id,opened_at) values
 ('e4400000-0000-4000-8000-000000000051','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041',1,repeat('a',64),'reserved','e4400000-0000-4000-8000-000000000061','e4400000-0000-4000-8000-000000000071',now()),
 ('e4400000-0000-4000-8000-000000000052','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041',2,repeat('b',64),'reserved','e4400000-0000-4000-8000-000000000063','e4400000-0000-4000-8000-000000000073',now()),
 ('e4400000-0000-4000-8000-000000000053','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041',3,repeat('c',64),'reserved','e4400000-0000-4000-8000-000000000065','e4400000-0000-4000-8000-000000000075',now()),
 ('e4400000-0000-4000-8000-000000000054','e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041',4,repeat('f',64),'reserved','e4400000-0000-4000-8000-000000000064','e4400000-0000-4000-8000-000000000074',now());

insert into public.digital_friend_vouchers(
 business_id,campaign_id,envelope_id,token_hash,status,expires_at,referred_customer_id,reserved_appointment_id,issued_at,redeemed_at,converted_new_customer,conversion_recorded_at
) values (
 'e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041','e4400000-0000-4000-8000-000000000051',repeat('d',64),'redeemed',now()+interval '7 days','e4400000-0000-4000-8000-000000000062','e4400000-0000-4000-8000-000000000072',now(),now(),true,now()
),(
 'e4400000-0000-4000-8000-000000000010','e4400000-0000-4000-8000-000000000041','e4400000-0000-4000-8000-000000000052',repeat('e',64),'expired',now()-interval '1 hour',null,null,now()-interval '1 day',null,false,null
);

select set_config('request.jwt.claim.sub','e4400000-0000-4000-8000-000000000001',true);

create temporary table e4_initial_results as
select public.get_digital_envelope_campaign_results(
 'e4400000-0000-4000-8000-000000000010',
 'e4400000-0000-4000-8000-000000000041',
 current_date-2,current_date+1
) as result;

select is((select (result->'summary'->>'envelopes_total')::integer from e4_initial_results),4,'quantidade de envelopes respeita tenant, campanha e período');
select is((select (result->'summary'->>'envelopes_opened')::integer from e4_initial_results),4,'aberturas são registradas separadamente do status atual');
select is((select (result->'summary'->>'returns')::integer from e4_initial_results),2,'retornos contam visitas do mimo da cliente e ignoram estorno');
select is((select (result->'summary'->>'vouchers_issued')::integer from e4_initial_results),2,'vales emitidos são contados pela data de emissão');
select is((select (result->'summary'->>'vouchers_used')::integer from e4_initial_results),1,'vale usado é contado pela reserva de primeira visita');
select is((select (result->'summary'->>'vouchers_expired')::integer from e4_initial_results),1,'vale expirado é contado pela data limite');
select is((select (result->'summary'->>'new_friends_converted')::integer from e4_initial_results),1,'conversão nova é distinta de cliente existente');
select is((select (result->'summary'->>'gifts_reserved')::integer from e4_initial_results),5,'mimos reservados incluem cliente e amiga, inclusive agendamento sem visita');
select is((select (result->'summary'->>'gifts_delivered')::integer from e4_initial_results),3,'mimos entregues exigem visita concluída e não estornada, sem depender do pagamento');
select is((select (result->'summary'->>'completed_visits')::integer from e4_initial_results),3,'visitas estornadas não entram nas concluídas válidas');
select is((select (result->'summary'->>'paid_visits')::integer from e4_initial_results),2,'visitas pagas são contadas separadamente');
select is((select (result->'summary'->>'pending_payment_visits')::integer from e4_initial_results),1,'visitas concluídas pendentes permanecem separadas');
select is((select (result->'summary'->>'paid_revenue')::numeric from e4_initial_results),150::numeric,'receita soma somente visitas pagas e não estornadas; agendamento isolado não entra');

set local role authenticated;

select is(public.set_customer_visit_payment_status(
 'e4400000-0000-4000-8000-000000000010',
 'e4400000-0000-4000-8000-000000000093',
 'paid'
)->>'payment_status','paid','gestor pode confirmar pagamento da visita');
select ok((select paid_at is not null from public.customer_visits where id='e4400000-0000-4000-8000-000000000093'),'confirmação registra timestamp de pagamento');

select is((public.get_digital_envelope_campaign_results(
 'e4400000-0000-4000-8000-000000000010',
 'e4400000-0000-4000-8000-000000000041',
 current_date-2,current_date+1
)->'summary'->>'paid_revenue')::numeric,175::numeric,'receita atualiza após confirmação de pagamento');
select is((public.get_digital_envelope_campaign_results(
 'e4400000-0000-4000-8000-000000000010',
 'e4400000-0000-4000-8000-000000000041',
 current_date-2,current_date+1
)->'summary'->>'paid_visits')::integer,3,'visita muda de pendente para paga uma única vez');
select is((public.get_digital_envelope_campaign_results(
 'e4400000-0000-4000-8000-000000000010',
 'e4400000-0000-4000-8000-000000000041',
 current_date-2,current_date+1
)->'summary'->>'pending_payment_visits')::integer,0,'visita deixa a fila de pagamento pendente');

select throws_ok(
 $$select public.get_digital_envelope_campaign_results('e4400000-0000-4000-8000-000000000011',null,current_date-1,current_date)$$,
 '42501','business_manager_required','gestor de um tenant não consulta resultados de outro tenant'
);

select * from finish();
reset role;
rollback;
