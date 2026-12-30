begin;
select plan(29);
select has_table('public','internal_notifications','tabela de notificações internas existe');
select has_column('public','internal_notifications','recipient_user_id','notificação possui destinatário explícito');
select has_index('public','internal_notifications','internal_notifications_event_recipient_unique','evento é idempotente por destinatário');
select has_function('public','mark_internal_notification_read',array['uuid','uuid'],'RPC de marcar como lida existe');
select ok(not has_table_privilege('anon','public.internal_notifications','SELECT'),'anon não lê notificações');
select ok(has_table_privilege('authenticated','public.internal_notifications','SELECT'),'authenticated pode consultar a própria inbox');
select ok(not has_function_privilege('anon','public.mark_internal_notification_read(uuid,uuid)','EXECUTE'),'anon não marca notificações');
select ok(has_function_privilege('authenticated','public.mark_internal_notification_read(uuid,uuid)','EXECUTE'),'authenticated pode marcar como lida');
select ok(not has_table_privilege('authenticated','public.internal_notifications','INSERT'),'cliente não insere notificações diretamente');
select ok(not has_table_privilege('authenticated','public.internal_notifications','UPDATE'),'cliente não altera notificações diretamente');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a7700000-0000-4000-8000-000000000001','a7-owner@example.test','{"full_name":"A7 Owner"}'),
 ('a7700000-0000-4000-8000-000000000002','a7-prof@example.test','{"full_name":"A7 Professional"}'),
 ('a7700000-0000-4000-8000-000000000003','a7-other@example.test','{"full_name":"A7 Other Owner"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a7700000-0000-4000-8000-000000000010','A7 Tenant','a7-tenant','a7700000-0000-4000-8000-000000000001'),
 ('a7700000-0000-4000-8000-000000000011','A7 Other Tenant','a7-other-tenant','a7700000-0000-4000-8000-000000000003');
insert into public.business_members(business_id,user_id,role) values
 ('a7700000-0000-4000-8000-000000000010','a7700000-0000-4000-8000-000000000001','owner'),
 ('a7700000-0000-4000-8000-000000000010','a7700000-0000-4000-8000-000000000002','professional'),
 ('a7700000-0000-4000-8000-000000000011','a7700000-0000-4000-8000-000000000003','owner');
insert into public.customers(id,business_id,full_name) values
 ('a7700000-0000-4000-8000-000000000020','a7700000-0000-4000-8000-000000000010','Cliente A7');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a7700000-0000-4000-8000-000000000030','a7700000-0000-4000-8000-000000000010','Serviço A7',60,80,true);
insert into public.professionals(id,business_id,user_id,display_name,is_active) values
 ('a7700000-0000-4000-8000-000000000040','a7700000-0000-4000-8000-000000000010','a7700000-0000-4000-8000-000000000002','Profissional A7',true);

insert into public.appointments(
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,status,source,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
) values (
 'a7700000-0000-4000-8000-000000000050','a7700000-0000-4000-8000-000000000010',
 'a7700000-0000-4000-8000-000000000020','a7700000-0000-4000-8000-000000000030',
 'a7700000-0000-4000-8000-000000000040',now()+interval '2 days',now()+interval '2 days 1 hour',
 'confirmed','public_qr','Serviço A7',60,80,'Profissional A7'
);
update public.appointments
set starts_at=starts_at+interval '1 day', ends_at=ends_at+interval '1 day'
where id='a7700000-0000-4000-8000-000000000050';
update public.appointments
set status='checked_in'
where id='a7700000-0000-4000-8000-000000000050';
update public.appointments
set status='cancelled',cancelled_at=now(),
    cancelled_by='a7700000-0000-4000-8000-000000000001',
    cancellation_reason='Cancelamento de teste A7'
where id='a7700000-0000-4000-8000-000000000050';

insert into public.walk_in_queue(
 id,business_id,customer_id,service_id,preferred_professional_id,status,queue_date,position,source
) values (
 'a7700000-0000-4000-8000-000000000060','a7700000-0000-4000-8000-000000000010',
 'a7700000-0000-4000-8000-000000000020','a7700000-0000-4000-8000-000000000030',
 'a7700000-0000-4000-8000-000000000040','waiting_validation',current_date,1,'staff'
);

select is((select count(*)::integer from public.internal_notifications where business_id='a7700000-0000-4000-8000-000000000010' and recipient_user_id='a7700000-0000-4000-8000-000000000001' and event_type='new_appointment'),1,'owner recebe novo agendamento');
select is((select count(*)::integer from public.internal_notifications where business_id='a7700000-0000-4000-8000-000000000010' and recipient_user_id='a7700000-0000-4000-8000-000000000002' and event_type='new_appointment'),1,'profissional recebe novo agendamento');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' and event_type='appointment_rescheduled'),1,'owner recebe remarcação');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000002' and event_type='appointment_rescheduled'),1,'profissional recebe remarcação');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' and event_type='appointment_check_in'),1,'owner recebe check-in de agendamento');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000002' and event_type='appointment_check_in'),1,'profissional recebe check-in de agendamento');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' and event_type='appointment_cancelled'),1,'owner recebe cancelamento');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000002' and event_type='appointment_cancelled'),1,'profissional recebe cancelamento');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' and event_type='queue_check_in'),1,'owner recebe entrada na fila');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000002' and event_type='queue_check_in'),1,'profissional preferida recebe entrada na fila');

set local role authenticated;
select set_config('request.jwt.claim.sub','a7700000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a7700000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from public.internal_notifications),5,'owner enxerga somente suas cinco notificações');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000002'),0,'owner não lê inbox do profissional');
select is(public.mark_internal_notification_read('a7700000-0000-4000-8000-000000000010',(select id from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' order by created_at limit 1)),true,'owner marca sua notificação como lida');
select ok((select read_at is not null from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' and read_at is not null limit 1),'marcação persiste read_at');

select set_config('request.jwt.claim.sub','a7700000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a7700000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.internal_notifications),5,'profissional enxerga somente suas cinco notificações');
select is((select count(*)::integer from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001'),0,'profissional não lê inbox do owner');

select set_config('request.jwt.claim.sub','a7700000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a7700000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from public.internal_notifications),0,'outro estabelecimento não enxerga notificações');
select is(public.mark_internal_notification_read('a7700000-0000-4000-8000-000000000010',(select id from public.internal_notifications where recipient_user_id='a7700000-0000-4000-8000-000000000001' limit 1)),false,'outro estabelecimento não marca notificação alheia');
select ok(exists(select 1 from pg_constraint where conname='calendar_reservations_no_overlap'),'constraint de não sobreposição A1 permanece instalada');

select * from finish();
rollback;
