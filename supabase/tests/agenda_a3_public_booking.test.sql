begin;
select plan(38);

select has_table('public','customer_privacy_events','trilha LGPD por finalidade criada');
select ok((select relrowsecurity from pg_class where oid='public.customer_privacy_events'::regclass),'RLS ativo na trilha LGPD');
select ok(not has_table_privilege('anon','public.customer_privacy_events','SELECT'),'anon não lê eventos LGPD');
select ok(not has_table_privilege('authenticated','public.customer_privacy_events','SELECT'),'authenticated não lê eventos LGPD');
select ok(not has_function_privilege('anon','public.public_available_slots(text,uuid,uuid,date)','EXECUTE'),'anon não executa disponibilidade interna');
select ok(not has_function_privilege('authenticated','public.public_available_slots(text,uuid,uuid,date)','EXECUTE'),'authenticated não executa disponibilidade interna');
select ok(has_function_privilege('service_role','public.public_available_slots(text,uuid,uuid,date)','EXECUTE'),'service_role executa disponibilidade');
select ok((select prosecdef from pg_proc where oid='public.public_available_slots(text,uuid,uuid,date)'::regprocedure),'disponibilidade SECURITY DEFINER');
select ok(not has_function_privilege('anon','public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz)','EXECUTE'),'anon não executa booking');
select ok(not has_function_privilege('authenticated','public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz)','EXECUTE'),'authenticated não executa booking');
select ok(has_function_privilege('service_role','public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz)','EXECUTE'),'service_role executa booking');
select ok((select prosecdef from pg_proc where oid='public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz)'::regprocedure),'booking SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.public_entry_context(text)'::regprocedure),'contexto A2 atualizado continua SECURITY DEFINER');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a9300000-0000-4000-8000-000000000101','a3-owner@example.test','{"full_name":"A3 Owner"}'),
 ('b9300000-0000-4000-8000-000000000101','a3-other@example.test','{"full_name":"A3 Other"}');
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('a9300000-0000-4000-8000-000000000111','Estabelecimento A3','a3-establishment','a9300000-0000-4000-8000-000000000101','UTC'),
 ('b9300000-0000-4000-8000-000000000111','Outro A3','a3-other','b9300000-0000-4000-8000-000000000101','UTC');
insert into public.business_members(business_id,user_id,role) values
 ('a9300000-0000-4000-8000-000000000111','a9300000-0000-4000-8000-000000000101','owner'),
 ('b9300000-0000-4000-8000-000000000111','b9300000-0000-4000-8000-000000000101','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a9300000-0000-4000-8000-000000000121','a9300000-0000-4000-8000-000000000111','Design de unhas',45,75,true),
 ('b9300000-0000-4000-8000-000000000121','b9300000-0000-4000-8000-000000000111','Serviço privado',60,100,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('a9300000-0000-4000-8000-000000000131','a9300000-0000-4000-8000-000000000111','Profissional A3',true),
 ('b9300000-0000-4000-8000-000000000131','b9300000-0000-4000-8000-000000000111','Profissional privada',true);
insert into public.business_hours(business_id,day_of_week,opens_at,closes_at,is_closed) values
 ('a9300000-0000-4000-8000-000000000111',1,'09:00','18:00',false),
 ('b9300000-0000-4000-8000-000000000111',1,'09:00','18:00',false);
insert into public.loyalty_programs(id,business_id,name,status,stamps_required,reward_title,created_by,activated_at)
values ('a9300000-0000-4000-8000-000000000141','a9300000-0000-4000-8000-000000000111','Fidelidade A3','active',5,'Benefício A3','a9300000-0000-4000-8000-000000000101',now());
insert into public.business_entry_links(business_id,token_hash,created_by) values
 ('a9300000-0000-4000-8000-000000000111',repeat('a',64),'a9300000-0000-4000-8000-000000000101'),
 ('b9300000-0000-4000-8000-000000000111',repeat('b',64),'b9300000-0000-4000-8000-000000000101');

select is(public.public_entry_context(repeat('a',64))->'loyaltyProgram'->>'name','Fidelidade A3','contexto expõe apenas nome do programa ativo');
select ok(jsonb_array_length(public.public_available_slots(repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,(date_trunc('week', current_date + interval '14 days')::date + 7))) > 0,'disponibilidade usa expediente e duração');
select ok(not (public.public_available_slots(repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,(date_trunc('week', current_date + interval '14 days')::date + 7))::text ~* '(phone|email|customer|appointment|calendar_reservation)'),'slots não revelam agenda ou PII');

set local role service_role;
select ok(
 (public.public_create_booking(
   repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
   'Cliente A3','(11) 99999-0000',true,true,false,'A3-TEST-BOOKING-KEY-0001',repeat('c',64),now()+interval '90 days'
 )->>'bookingReference') is not null,
 'booking público cria reserva e referência opaca'
);
select ok(
 (public.public_create_booking(
   repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
   'Cliente A3','(11) 99999-0000',true,true,false,'A3-TEST-BOOKING-KEY-0001',repeat('d',64),now()+interval '90 days'
 )->>'bookingReference') is not null,
 'retry idempotente retorna a mesma reserva'
);
select is(
 (select count(*)::integer from public.appointments where public_idempotency_key='A3-TEST-BOOKING-KEY-0001'),
 1,'retry não duplica appointment'
);
select ok(
 (select count(*)=1 from public.loyalty_memberships lm join public.appointments a on a.customer_id=lm.customer_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and lm.status='active'),
 'consentimento afirmativo cria adesão ativa'
);
select ok(
 (select count(*)=1 from public.loyalty_card_links l join public.loyalty_memberships m on m.id=l.membership_id join public.appointments a on a.customer_id=m.customer_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and l.revoked_at is null and l.token_hash=repeat('d',64)),
 'retry rotaciona o hash do cartão sem guardar token puro'
);
reset role;

select is(
 (select count(*)::integer from public.customer_privacy_events e join public.appointments a on a.id=e.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001'),
 3,'três finalidades LGPD registradas separadamente'
);
select is(
 (select decision from public.customer_privacy_events e join public.appointments a on a.id=e.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and e.purpose='appointment_data'),
 'accepted','tratamento necessário foi aceito'
);
select is(
 (select decision from public.customer_privacy_events e join public.appointments a on a.id=e.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and e.purpose='loyalty_program'),
 'accepted','fidelidade tem consentimento próprio'
);
select is(
 (select decision from public.customer_privacy_events e join public.appointments a on a.id=e.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and e.purpose='marketing_contact'),
 'declined','marketing permanece independente'
);
select ok(
 (select c.communication_consent=false from public.customers c join public.appointments a on a.customer_id=c.id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001'),
 'recusa de marketing não é sobrescrita pelo aceite do agendamento'
);
select ok(
 (select c.phone='5511999990000' from public.customers c join public.appointments a on a.customer_id=c.id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001'),
 'WhatsApp normalizado é gravado no CRM'
);
select ok(
 (select count(*)=1 from public.calendar_reservations cr join public.appointments a on a.id=cr.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and cr.status='active'),
 'reserva cria ocupação no mesmo fluxo transacional'
);
select ok(
 (public.public_create_booking(
   repeat('a',64),'b9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
   'Cliente A3','5511999990000',true,false,false,'A3-OTHER-TENANT-KEY-0001',repeat('e',64),now()+interval '90 days'
  )->>'error')='service_unavailable',
 'token do tenant A não aceita service id do tenant B'
);
select ok(
 (public.public_create_booking(
   repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
   'Cliente A3','5511999990000',false,false,false,'A3-NO-CONSENT-KEY-0001',repeat('f',64),now()+interval '90 days'
 )->>'error')='booking_consent_required',
 'booking sem aceite necessário é recusado'
);
select ok(
 (public.public_create_booking(
   repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
   'Cliente A3','5511999990000',true,false,false,'A3-CONFLICT-KEY-0001',repeat('1',64),now()+interval '90 days'
 )->>'error')='slot_unavailable',
 'slot ocupado é recusado sem revelar cliente ou telefone'
);
select is(
 (select count(*)::integer from public.appointments where business_id='a9300000-0000-4000-8000-000000000111'),
 1,'conflito não cria cliente ou agendamento parcial'
);
select ok(
 not ((
   select public.public_create_booking(
     repeat('a',64),'a9300000-0000-4000-8000-000000000121',null,((date_trunc('week', current_date + interval '14 days')::date + 7)::timestamp + time '10:00') at time zone 'UTC',
     'Cliente A3','5511999990000',true,false,false,'A3-OTHER-CONFLICT-KEY-0001',repeat('2',64),now()+interval '90 days'
   )::text
 ) ~ '5511999990000'),
 'resposta de booking não expõe WhatsApp'
);
select ok(
 (select count(*)=1 from public.appointments where public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and ends_at=starts_at+interval '45 minutes'),
 'duração final vem do serviço cadastrado'
);
select ok(
 (select count(*)=1 from public.customer_privacy_events e join public.appointments a on a.id=e.appointment_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and e.purpose='marketing_contact' and e.decision='declined'),
 'não há consentimento implícito de comunicação'
);
select is(
 (select count(*)::integer from public.loyalty_memberships m join public.loyalty_programs lp on lp.id=m.program_id join public.appointments a on a.customer_id=m.customer_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and m.status='active' and lp.status='active'),
 1,'consentimento cria membership no programa ativo'
);
select ok(
 (select count(*)=1 from public.loyalty_card_links l join public.loyalty_memberships m on m.id=l.membership_id join public.appointments a on a.customer_id=m.customer_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and l.revoked_at is null and l.token_hash ~ '^[0-9a-f]{64}
select * from finish();
rollback;
),
 'cartão ativo persiste apenas hash hexadecimal'
);
select is(
 (select count(*)::integer from public.loyalty_card_links l join public.loyalty_memberships m on m.id=l.membership_id join public.appointments a on a.customer_id=m.customer_id where a.public_idempotency_key='A3-TEST-BOOKING-KEY-0001' and l.revoked_at is not null),
 1,'retry revoga o cartão anterior ao rotacionar o link'
);
select * from finish();
rollback;
