begin;
select plan(17);
select has_function('public','staff_complete_appointment',array['uuid','uuid'],'RPC de conclusão existe');
select has_column('public','customer_visits','source_appointment_id','visita referencia o agendamento de origem');
select ok(exists(select 1 from pg_indexes where schemaname='public' and indexname='customer_visits_one_per_appointment_uidx'),'índice único garante uma visita por appointment');
select ok(has_function_privilege('authenticated','public.staff_complete_appointment(uuid,uuid)','EXECUTE'),'authenticated pode chamar RPC administrativa');
select ok(not has_function_privilege('anon','public.staff_complete_appointment(uuid,uuid)','EXECUTE'),'anon não pode concluir appointment');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a6600000-0000-4000-8000-000000000001','a6-owner@example.test','{"full_name":"A6 Owner"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a6600000-0000-4000-8000-000000000010','A6 Tenant','a6-tenant','a6600000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000001','owner');
insert into public.customers(id,business_id,full_name) values
 ('a6600000-0000-4000-8000-000000000020','a6600000-0000-4000-8000-000000000010','Cliente A6 Teste');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a6600000-0000-4000-8000-000000000030','a6600000-0000-4000-8000-000000000010','Serviço A6',60,75,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('a6600000-0000-4000-8000-000000000040','a6600000-0000-4000-8000-000000000010','Profissional A6',true);
insert into public.loyalty_programs(id,business_id,name,status,stamps_required,reward_title,created_by,activated_at) values
 ('a6600000-0000-4000-8000-000000000050','a6600000-0000-4000-8000-000000000010','Programa A6','active',5,'Benefício A6','a6600000-0000-4000-8000-000000000001',now()-interval '1 day');
insert into public.loyalty_memberships(id,business_id,program_id,customer_id,consent_method,joined_at,consented_at) values
 ('a6600000-0000-4000-8000-000000000060','a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000050','a6600000-0000-4000-8000-000000000020','in_person',now()-interval '1 day',now()-interval '1 day');
insert into public.appointments(id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,status,source,service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot)
values ('a6600000-0000-4000-8000-000000000070','a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000020','a6600000-0000-4000-8000-000000000030','a6600000-0000-4000-8000-000000000040',now()-interval '2 hours',now()-interval '1 hour','confirmed','staff','Serviço A6',60,75,'Profissional A6');
insert into public.calendar_reservations(business_id,professional_id,appointment_id,reservation_type,starts_at,ends_at,status)
values ('a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000040','a6600000-0000-4000-8000-000000000070','appointment',now()-interval '2 hours',now()-interval '1 hour','active');

set local role authenticated;
select set_config('request.jwt.claim.sub','a6600000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a6600000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok($$select public.staff_complete_appointment('a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000070')$$,'concluir appointment cria visita e processa fidelidade');
select is((select status from public.appointments where id='a6600000-0000-4000-8000-000000000070'),'completed','appointment passa para completed');
select is((select status from public.calendar_reservations where appointment_id='a6600000-0000-4000-8000-000000000070'),'released','conclusão libera a reserva da agenda');
select is((select count(*)::integer from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'),1,'existe uma única visita vinculada');
select is((select count(*)::integer from public.loyalty_ledger where event_type='stamp' and source_visit_id=(select id from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070')),1,'conclusão gera exatamente um carimbo');
select lives_ok($$select public.staff_complete_appointment('a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000070')$$,'retry de conclusão é aceito');
select is((select count(*)::integer from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'),1,'retry não duplica visita');
select is((select count(*)::integer from public.loyalty_ledger where event_type='stamp' and source_visit_id=(select id from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070')),1,'retry não duplica carimbo');

select lives_ok($$select public.reverse_customer_visit((select id from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'),'Estorno de teste A6')$$,'estorno do atendimento concluído continua funcionando');
select is((select reversed_at is not null from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'),true,'visita estornada permanece no histórico');
select is((select count(*)::integer from public.loyalty_ledger where event_type='reversal' and reverses_entry_id=(select id from public.loyalty_ledger where event_type='stamp' and source_visit_id=(select id from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'))),1,'estorno gera um evento compensatório único');
select is(public.reverse_customer_visit((select id from public.customer_visits where source_appointment_id='a6600000-0000-4000-8000-000000000070'),'Estorno de teste A6')->>'status','already_reversed','retry de estorno não duplica reversão');

select * from finish();
rollback;
