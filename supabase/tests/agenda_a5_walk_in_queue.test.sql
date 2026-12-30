begin;
select plan(21);
select has_function('public','public_join_walk_in_queue',array['text','uuid','uuid','text','text','boolean','text'],'RPC público de entrada na fila existe');
select has_function('public','staff_accept_walk_in_queue',array['uuid','uuid','uuid','timestamp with time zone','text'],'RPC de validação e atribuição existe');
select has_function('public','staff_decline_walk_in_queue',array['uuid','uuid','text'],'RPC de recusa existe');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a5500000-0000-4000-8000-000000000001','a5-owner@example.test','{"full_name":"A5 Owner"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a5500000-0000-4000-8000-000000000010','A5 Tenant','a5-tenant','a5500000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('a5500000-0000-4000-8000-000000000010','a5500000-0000-4000-8000-000000000001','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a5500000-0000-4000-8000-000000000021','a5500000-0000-4000-8000-000000000010','Serviço balcão',45,35,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('a5500000-0000-4000-8000-000000000031','a5500000-0000-4000-8000-000000000010','Profissional A5',true);
insert into public.business_entry_links(business_id,token_hash,created_by) values
 ('a5500000-0000-4000-8000-000000000010',repeat('a',64),'a5500000-0000-4000-8000-000000000001');

select set_config('test.a5.first', public.public_join_walk_in_queue(
 repeat('a',64),'a5500000-0000-4000-8000-000000000021',null,
 'Cliente Fila A5','11987654321',true,'a5-first-idempotency-0001'
)::text,true);
select lives_ok(
 $$select public.public_join_walk_in_queue(
 repeat('a',64),'a5500000-0000-4000-8000-000000000021',null,
 'Cliente Fila A5','11987654321',true,'a5-first-idempotency-0001')$$,
 'cliente consegue entrar na fila pelo QR');
select is(
 (current_setting('test.a5.first')::jsonb->>'status'),
 'waiting_validation','entrada pública aguarda validação');
select is(
 (select count(*)::integer from public.walk_in_queue
  where business_id='a5500000-0000-4000-8000-000000000010'),
 1,'check-in cria apenas um item na fila');
select is(
 (select queue_consent_at is not null and source='public_qr'
  from public.walk_in_queue where business_id='a5500000-0000-4000-8000-000000000010'),
 true,'check-in registra consentimento e origem QR');
select is(
 (select communication_consent from public.customers
  where business_id='a5500000-0000-4000-8000-000000000010'),
 false,'check-in não concede consentimento de marketing');
select is(
 (public.public_join_walk_in_queue(
 repeat('a',64),'a5500000-0000-4000-8000-000000000021',null,
 'Cliente Fila A5','11987654321',true,'a5-first-idempotency-0001')->>'queueReference'),
 (current_setting('test.a5.first')::jsonb->>'queueReference'),
 'repetição idempotente retorna a mesma senha');
select set_config('test.a5.second', public.public_join_walk_in_queue(
 repeat('a',64),'a5500000-0000-4000-8000-000000000021',null,
 'Segunda Cliente A5','11987654322',true,'a5-second-idempotency-0002'
)::text,true);
update public.walk_in_queue
set queue_date='2030-03-04'
where business_id='a5500000-0000-4000-8000-000000000010';

set local role authenticated;
select set_config('request.jwt.claim.sub','a5500000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5500000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.staff_accept_walk_in_queue(
 'a5500000-0000-4000-8000-000000000010',
 (select id from public.walk_in_queue where public_reference=(current_setting('test.a5.first')::jsonb->>'queueReference')::uuid),
 'a5500000-0000-4000-8000-000000000031','2030-03-04 10:00+00',null)$$,
 'equipe valida e atribui profissional, criando atendimento');
select is(
 (select status from public.walk_in_queue
  where public_reference=(current_setting('test.a5.first')::jsonb->>'queueReference')::uuid),
 'accepted','fila passa para aceita após atribuição');
select is(
 (select source from public.appointments
  where id=(select appointment_id from public.walk_in_queue
   where public_reference=(current_setting('test.a5.first')::jsonb->>'queueReference')::uuid)),
 'walk_in','atendimento entra na agenda com origem walk-in');
select is(
 (select count(*)::integer from public.calendar_reservations
  where appointment_id=(select appointment_id from public.walk_in_queue
   where public_reference=(current_setting('test.a5.first')::jsonb->>'queueReference')::uuid)
   and status='active'),
 1,'atendimento aceito cria reserva ativa pareada');
select throws_ok(
 $$select public.staff_accept_walk_in_queue(
 'a5500000-0000-4000-8000-000000000010',
 (select id from public.walk_in_queue where public_reference=(current_setting('test.a5.second')::jsonb->>'queueReference')::uuid),
 'a5500000-0000-4000-8000-000000000031','2030-03-04 10:00+00',null)$$,
 '23P01','walk_in_slot_unavailable','conflito de agenda impede atribuição');
select is(
 (select status from public.walk_in_queue
  where public_reference=(current_setting('test.a5.second')::jsonb->>'queueReference')::uuid),
 'waiting_validation','conflito mantém o segundo check-in aguardando');
select is(
 (select count(*)::integer from public.appointments
  where business_id='a5500000-0000-4000-8000-000000000010'),
 1,'conflito não cria atendimento duplicado');
select lives_ok(
 $$select public.staff_decline_walk_in_queue(
 'a5500000-0000-4000-8000-000000000010',
 (select id from public.walk_in_queue where public_reference=(current_setting('test.a5.second')::jsonb->>'queueReference')::uuid),
 'Sem disponibilidade no restante do dia')$$,
 'equipe pode recusar check-in com justificativa');
select is(
 (select status from public.walk_in_queue
  where public_reference=(current_setting('test.a5.second')::jsonb->>'queueReference')::uuid),
 'declined','recusa preserva estado terminal na fila');
select ok(
 not has_function_privilege('anon','public.public_join_walk_in_queue(text,uuid,uuid,text,text,boolean,text)','EXECUTE'),
 'anon não pode chamar a RPC diretamente');
select ok(
 has_function_privilege('authenticated','public.staff_accept_walk_in_queue(uuid,uuid,uuid,timestamptz,text)','EXECUTE'),
 'usuários autenticados recebem apenas a RPC administrativa protegida');
select ok(
 exists(select 1 from pg_constraint where conname='calendar_reservations_no_overlap'),
 'constraint de não sobreposição A1 permanece instalada');

select * from finish();
rollback;
