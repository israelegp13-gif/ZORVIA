begin;
select plan(21);

select has_function('public','public_digital_envelope_context',array['text'],'contexto público do envelope existe');
select ok(has_function_privilege('service_role','public.public_digital_envelope_context(text)','EXECUTE'),'somente backend executa contexto público');
select ok(not has_function_privilege('anon','public.public_digital_envelope_context(text)','EXECUTE'),'anon não chama RPC interno');
select ok((select prosecdef from pg_proc where oid='public.public_digital_envelope_context(text)'::regprocedure),'contexto roda com privilégio controlado');
select ok((select prosecdef from pg_proc where oid='public.public_available_slots(text,uuid,uuid,date)'::regprocedure),'disponibilidade mantém SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz,boolean)'::regprocedure),'booking mantém wrapper A8 de consentimento de lembretes');

insert into auth.users(id,email,raw_user_meta_data) values
 ('e2000000-0000-4000-8000-000000000001','e2-owner@example.test','{"full_name":"E2 Owner"}');
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('e2000000-0000-4000-8000-000000000010','E2 Envelope Tenant','e2-envelope-tenant','e2000000-0000-4000-8000-000000000001','UTC');
insert into public.business_members(business_id,user_id,role) values
 ('e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000001','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('e2000000-0000-4000-8000-000000000021','e2000000-0000-4000-8000-000000000010','Serviço elegível E2',45,80,true),
 ('e2000000-0000-4000-8000-000000000022','e2000000-0000-4000-8000-000000000010','Serviço fora da campanha E2',30,50,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('e2000000-0000-4000-8000-000000000031','e2000000-0000-4000-8000-000000000010','Profissional E2',true);
insert into public.business_hours(business_id,day_of_week,opens_at,closes_at,is_closed) values
 ('e2000000-0000-4000-8000-000000000010',1,'09:00','18:00',false);
insert into public.digital_envelope_campaigns(
 id,business_id,name,starts_on,ends_on,quantity_total,customer_gift,friend_gift,status,created_by,activated_at
) values (
 'e2000000-0000-4000-8000-000000000041','e2000000-0000-4000-8000-000000000010',
 'Campanha E2 de teste',current_date,current_date+30,2,
 'Hidratação express de cortesia','Escova finalizadora para uma amiga','active',
 'e2000000-0000-4000-8000-000000000001',now()
);
insert into public.digital_envelope_campaign_services(business_id,campaign_id,service_id) values
 ('e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000041','e2000000-0000-4000-8000-000000000021');
insert into public.digital_envelopes(id,business_id,campaign_id,envelope_number,token_hash,status) values
 ('e2000000-0000-4000-8000-000000000051','e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000041',1,repeat('c',64),'sealed'),
 ('e2000000-0000-4000-8000-000000000052','e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000041',2,repeat('e',64),'sealed');
insert into public.digital_friend_vouchers(business_id,campaign_id,envelope_id,token_hash) values
 ('e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000041','e2000000-0000-4000-8000-000000000051',repeat('d',64)),
 ('e2000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000041','e2000000-0000-4000-8000-000000000052',repeat('f',64));

set local role service_role;
select ok(
 public.public_digital_envelope_context(repeat('c',64))->'gifts'->>'customerGift'='Hidratação express de cortesia',
 'abertura revela o mimo da cliente'
);
select ok(
 public.public_digital_envelope_context(repeat('c',64))->'gifts'->>'friendGift'='Escova finalizadora para uma amiga',
 'abertura revela o mimo de indicação sem emitir o vale'
);
select is(
 (select status from public.digital_envelopes where id='e2000000-0000-4000-8000-000000000051'),
 'opened','primeira abertura muda sealed para opened'
);
select ok(
 not (public.public_digital_envelope_context(repeat('e',64))::text ~ repeat('e',64)),
 'contexto público não revela hashes/token'
);
select ok(
 jsonb_array_length(public.public_digital_envelope_context(repeat('c',64))->'services')=1,
 'catálogo contém apenas serviço selecionado na campanha'
);
select ok(
 jsonb_array_length(public.public_available_slots(
  repeat('c',64),'e2000000-0000-4000-8000-000000000021',null,
  (date_trunc('week',current_date+interval '14 days')::date+7)
 ))>0,
 'disponibilidade usa expediente e agenda real'
);
select is(
 jsonb_array_length(public.public_available_slots(
  repeat('c',64),'e2000000-0000-4000-8000-000000000022',null,
  (date_trunc('week',current_date+interval '14 days')::date+7)
 )),
 0,'serviço fora da campanha não recebe horários'
);
select is(
 (public.public_create_booking(
  repeat('c',64),'e2000000-0000-4000-8000-000000000022',null,
  (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '10:00') at time zone 'UTC'),
  'Cliente E2','(11) 99999-1111',true,false,false,'E2-NOT-ELIGIBLE-KEY-001',null,null,false
 )->>'error'),
 'service_unavailable','booking recusa serviço fora da campanha'
);

select ok(
 (public.public_create_booking(
  repeat('c',64),'e2000000-0000-4000-8000-000000000021',null,
  (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '10:00') at time zone 'UTC'),
  'Cliente E2','(11) 99999-1111',true,false,false,'E2-BOOKING-IDEMPOTENCY-001',null,null,false
 )->>'bookingReference') is not null,
 'booking reserva horário e confirma agendamento'
);
select is((select status from public.digital_envelopes where id='e2000000-0000-4000-8000-000000000051'),'reserved','envelope muda para reserved');
select ok((select claimed_customer_id is not null and reserved_appointment_id is not null from public.digital_envelopes where id='e2000000-0000-4000-8000-000000000051'),'reserva vincula cliente e appointment ao envelope');
select is((select count(*)::integer from public.appointments where business_id='e2000000-0000-4000-8000-000000000010'),1,'booking cria apenas um appointment');
select is((select count(*)::integer from public.calendar_reservations where business_id='e2000000-0000-4000-8000-000000000010' and status='active'),1,'agenda registra ocupação no mesmo fluxo');
select is((select count(*)::integer from public.appointment_reminder_queue where business_id='e2000000-0000-4000-8000-000000000010'),0,'E2 não envia nem agenda lembrete sem consentimento específico');

select ok(
 (public.public_create_booking(
  repeat('c',64),'e2000000-0000-4000-8000-000000000021',null,
  (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '10:00') at time zone 'UTC'),
  'Cliente E2','(11) 99999-1111',true,false,false,'E2-BOOKING-IDEMPOTENCY-001',null,null,false
 )->>'bookingReference') is not null,
 'retry com a mesma chave retorna a reserva original'
);
select is((select count(*)::integer from public.appointments where public_idempotency_key='E2-BOOKING-IDEMPOTENCY-001'),1,'retry não duplica appointment');
select is(
 (public.public_create_booking(
  repeat('c',64),'e2000000-0000-4000-8000-000000000021',null,
  (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '11:00') at time zone 'UTC'),
  'Outra pessoa','(11) 99999-2222',true,false,false,'E2-SECOND-CLAIM-KEY-001',null,null,false
 )->>'error'),
 'envelope_unavailable','token reservado não pode gerar outro agendamento'
);
select is(
 (public.public_create_booking(
  repeat('e',64),'e2000000-0000-4000-8000-000000000021',null,
  (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '11:00') at time zone 'UTC'),
  'Cliente E2','(11) 99999-1111',true,false,false,'E2-SAME-CUSTOMER-KEY-001',null,null,false
 )->>'error'),
 'envelope_unavailable','mesma cliente não pode reivindicar outro envelope na campanha'
);
select is((select count(*)::integer from public.appointments where business_id='e2000000-0000-4000-8000-000000000010'),1,'tentativas duplicadas não criam appointment extra');
select ok(public.public_digital_envelope_context(repeat('c',64)) is null,'envelope reservado não pode ser aberto novamente');
select * from finish();
reset role;
rollback;
