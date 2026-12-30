begin;
select plan(30);
select has_table('public','whatsapp_reminder_templates','templates de lembrete existem');
select has_table('public','appointment_reminder_queue','fila de lembretes existe');
select has_column('public','appointments','whatsapp_reminder_consent_at','consentimento específico é registrado no agendamento');
select has_column('public','appointments','whatsapp_reminder_consent_version','versão do aviso é preservada');
select has_function('public','public_create_booking',array['text','uuid','uuid','timestamp with time zone','text','text','boolean','boolean','boolean','text','text','timestamp with time zone','boolean'],'RPC pública aceita consentimento de lembrete separado');
select has_function('private','queue_appointment_reminder',array['uuid','uuid'],'função interna prepara lembrete');
select has_trigger('public','appointments','appointments_sync_reminder_queue','trigger sincroniza fila com agenda');
select ok(not has_table_privilege('anon','public.appointment_reminder_queue','SELECT'),'anon não lê a fila');
select ok(has_table_privilege('authenticated','public.appointment_reminder_queue','SELECT'),'equipe autorizada pode consultar a fila');
select ok(not (has_table_privilege('authenticated','public.appointment_reminder_queue','INSERT') or has_table_privilege('authenticated','public.appointment_reminder_queue','UPDATE') or has_table_privilege('authenticated','public.appointment_reminder_queue','DELETE')),'cliente não escreve na fila');
select ok(has_table_privilege('authenticated','public.whatsapp_reminder_templates','SELECT'),'equipe autorizada pode ler templates');
select ok(not has_table_privilege('anon','public.whatsapp_reminder_templates','SELECT'),'anon não lê templates');
select ok(not has_function_privilege('anon','public.public_create_booking(text,uuid,uuid,timestamp with time zone,text,text,boolean,boolean,boolean,text,text,timestamp with time zone,boolean)','EXECUTE'),'anon não chama RPC privilegiada');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a8800000-0000-4000-8000-000000000001','a8-owner@example.test','{"full_name":"A8 Owner"}'),
 ('a8800000-0000-4000-8000-000000000002','a8-outsider@example.test','{"full_name":"A8 Outsider"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a8800000-0000-4000-8000-000000000010','A8 Tenant','a8-tenant','a8800000-0000-4000-8000-000000000001'),
 ('a8800000-0000-4000-8000-000000000011','A8 Other Tenant','a8-other-tenant','a8800000-0000-4000-8000-000000000002');
insert into public.business_members(business_id,user_id,role) values
 ('a8800000-0000-4000-8000-000000000010','a8800000-0000-4000-8000-000000000001','owner'),
 ('a8800000-0000-4000-8000-000000000011','a8800000-0000-4000-8000-000000000002','owner');
insert into public.customers(id,business_id,full_name,phone) values
 ('a8800000-0000-4000-8000-000000000020','a8800000-0000-4000-8000-000000000010','Cliente Fictícia A8','5511999990000');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a8800000-0000-4000-8000-000000000030','a8800000-0000-4000-8000-000000000010','Serviço A8',60,0,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('a8800000-0000-4000-8000-000000000040','a8800000-0000-4000-8000-000000000010','Profissional A8',true);

insert into public.appointments(
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,status,source,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot,
 whatsapp_reminder_consent_at,whatsapp_reminder_consent_version
) values (
 'a8800000-0000-4000-8000-000000000050','a8800000-0000-4000-8000-000000000010',
 'a8800000-0000-4000-8000-000000000020','a8800000-0000-4000-8000-000000000030',
 'a8800000-0000-4000-8000-000000000040',now()+interval '4 days',now()+interval '4 days 1 hour',
 'confirmed','public_qr','Serviço A8',60,0,'Profissional A8',null,null
);
insert into public.customer_privacy_events(business_id,customer_id,appointment_id,purpose,decision,notice_version)
values ('a8800000-0000-4000-8000-000000000010','a8800000-0000-4000-8000-000000000020','a8800000-0000-4000-8000-000000000050','whatsapp_reminders','accepted','2026-12-30-a8-v1');
update public.appointments set whatsapp_reminder_consent_at=now(),whatsapp_reminder_consent_version='2026-12-30-a8-v1'
where id='a8800000-0000-4000-8000-000000000050';
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),1,'consentimento gera exatamente um lembrete');
select is((select reminder_kind from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),'appointment_24h','agenda com antecedência usa modelo de 24 horas');
select ok((select scheduled_for>=send_window_starts_at and scheduled_for<send_window_ends_at from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),'horário calculado respeita janela');
select ok((select extract(hour from scheduled_for at time zone 'America/Sao_Paulo') between 9 and 17 from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),'envio futuro fica entre 09h e 18h local');
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and template_body_snapshot like '%{{customer_name}}%'),1,'template é preservado como snapshot parametrizado');

update public.appointments set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day'
where id='a8800000-0000-4000-8000-000000000050';
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='cancelled' and cancellation_reason='appointment_rescheduled'),1,'remarcação cancela a programação antiga');
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),1,'remarcação cria nova programação');
update public.appointments
set status='cancelled',cancelled_at=now(),
    cancelled_by='a8800000-0000-4000-8000-000000000001',
    cancellation_reason='Cancelamento de teste A8'
where id='a8800000-0000-4000-8000-000000000050';
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='scheduled'),0,'cancelamento remove lembretes pendentes');
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000050' and status='cancelled' and cancellation_reason='appointment_cancelled'),2,'cancelamento preserva histórico das duas programações');

insert into public.appointments(
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,status,source,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
) values (
 'a8800000-0000-4000-8000-000000000051','a8800000-0000-4000-8000-000000000010',
 'a8800000-0000-4000-8000-000000000020','a8800000-0000-4000-8000-000000000030',
 'a8800000-0000-4000-8000-000000000040',now()+interval '4 days',now()+interval '4 days 1 hour',
 'confirmed','staff','Serviço A8',60,0,'Profissional A8'
);
select is((select count(*)::integer from public.appointment_reminder_queue where appointment_id='a8800000-0000-4000-8000-000000000051'),0,'sem consentimento não cria lembrete');

set local role authenticated;
select set_config('request.jwt.claim.sub','a8800000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a8800000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from public.appointment_reminder_queue where business_id='a8800000-0000-4000-8000-000000000010'),2,'owner consulta somente a fila do seu negócio');
select is((select count(*)::integer from public.appointment_reminder_queue where business_id='a8800000-0000-4000-8000-000000000011'),0,'owner não consulta fila de outro negócio');
select is((select count(*)::integer from public.whatsapp_reminder_templates where business_id is null),2,'templates globais estão disponíveis para a equipe');
select is((select count(*)::integer from public.whatsapp_reminder_templates where business_id='a8800000-0000-4000-8000-000000000011'),0,'owner não lê templates privados de outro negócio');

select set_config('request.jwt.claim.sub','a8800000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a8800000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.appointment_reminder_queue where business_id='a8800000-0000-4000-8000-000000000010'),0,'outro estabelecimento não lê a fila');

select ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname ilike '%send%whatsapp%'),'nenhum executor de envio WhatsApp foi criado');
select ok(exists(select 1 from pg_constraint where conname='calendar_reservations_no_overlap'),'constraint de não sobreposição da agenda permanece');

select * from finish();
rollback;
