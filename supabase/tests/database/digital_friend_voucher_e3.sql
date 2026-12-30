begin;
select plan(32);

select has_function('public','public_rotate_friend_voucher_token',array['text'],'reemitir vale da amiga com token do envelope');
select has_function('public','public_friend_voucher_context',array['text'],'contexto do vale da amiga existe');
select has_function('public','public_friend_available_slots',array['text','uuid','uuid','date'],'consulta de horários do vale existe');
select has_function('public','public_friend_create_booking',array['text','uuid','uuid','timestamp with time zone','text','text','boolean','boolean','boolean','boolean','text','text','timestamp with time zone'],'booking do vale existe');
select ok(has_function_privilege('service_role','public.public_friend_voucher_context(text)','EXECUTE'),'backend executa contexto público');
select ok(not has_function_privilege('anon','public.public_friend_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,boolean,text,text,timestamptz)','EXECUTE'),'anon não chama RPC interno de booking');

insert into auth.users(id,email,raw_user_meta_data) values
 ('e3000000-0000-4000-8000-000000000001','e3-owner@example.test','{"full_name":"E3 Owner"}');
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('e3000000-0000-4000-8000-000000000010','E3 Friend Tenant','e3-friend-tenant','e3000000-0000-4000-8000-000000000001','UTC'),
 ('e3000000-0000-4000-8000-000000000011','E3 Other Tenant','e3-other-tenant','e3000000-0000-4000-8000-000000000001','UTC');
insert into public.business_members(business_id,user_id,role) values
 ('e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000001','owner'),
 ('e3000000-0000-4000-8000-000000000011','e3000000-0000-4000-8000-000000000001','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('e3000000-0000-4000-8000-000000000021','e3000000-0000-4000-8000-000000000010','Serviço elegível E3',45,80,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000010','Profissional E3',true);
insert into public.business_hours(business_id,day_of_week,opens_at,closes_at,is_closed) values
 ('e3000000-0000-4000-8000-000000000010',1,'09:00','18:00',false);
insert into public.digital_envelope_campaigns(
 id,business_id,name,starts_on,ends_on,quantity_total,customer_gift,friend_gift,status,created_by,activated_at
) values (
 'e3000000-0000-4000-8000-000000000041','e3000000-0000-4000-8000-000000000010',
 'Campanha E3 de teste',current_date,current_date+20,3,
 'Hidratação express','Escova de boas-vindas','active','e3000000-0000-4000-8000-000000000001',now()
);
insert into public.digital_envelope_campaign_services(business_id,campaign_id,service_id) values
 ('e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041','e3000000-0000-4000-8000-000000000021');
insert into public.digital_envelopes(id,business_id,campaign_id,envelope_number,token_hash,status) values
 ('e3000000-0000-4000-8000-000000000051','e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041',1,repeat('a',64),'sealed'),
 ('e3000000-0000-4000-8000-000000000052','e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041',2,repeat('b',64),'sealed'),
 ('e3000000-0000-4000-8000-000000000053','e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041',3,repeat('c',64),'sealed');
insert into public.digital_friend_vouchers(business_id,campaign_id,envelope_id,token_hash) values
 ('e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041','e3000000-0000-4000-8000-000000000051',repeat('d',64)),
 ('e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041','e3000000-0000-4000-8000-000000000052',repeat('e',64)),
 ('e3000000-0000-4000-8000-000000000010','e3000000-0000-4000-8000-000000000041','e3000000-0000-4000-8000-000000000053',repeat('f',64));
insert into public.customers(id,business_id,full_name,phone,communication_consent) values
 ('e3000000-0000-4000-8000-000000000061','e3000000-0000-4000-8000-000000000010','Amiga já cadastrada','55619999990002',false);
insert into public.loyalty_programs(id,business_id,name,description,status,reward_title,created_by,activated_at) values
 ('e3000000-0000-4000-8000-000000000071','e3000000-0000-4000-8000-000000000010','Fidelidade E3','Programa opcional','active','Mimo de retorno','e3000000-0000-4000-8000-000000000001',now());

set local role service_role;
create temporary table e3_tokens as
select
 public.public_digital_envelope_context(repeat('a',64))->'friendVoucher'->>'token' as new_friend_token,
 public.public_digital_envelope_context(repeat('b',64))->'friendVoucher'->>'token' as existing_friend_token,
 public.public_digital_envelope_context(repeat('c',64))->'friendVoucher'->>'token' as consent_friend_token;

select ok((select new_friend_token is not null from e3_tokens),'envelope emite link individual da amiga');
create temporary table e3_old_friend_token as select consent_friend_token from e3_tokens;
update e3_tokens set consent_friend_token=public.public_rotate_friend_voucher_token(repeat('c',64));
select ok((select consent_friend_token is not null from e3_tokens),'link da amiga pode ser reemitido com rotação segura');
select ok(public.public_friend_voucher_context(encode(extensions.digest(convert_to((select consent_friend_token from e3_old_friend_token),'UTF8'),'sha256'),'hex')) is null,'rotação invalida o link anterior');
select is((select status from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051'),'issued','vale passa a issued');
select ok((select expires_at>now() and expires_at<=now()+interval '30 days' from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051'),'validade não excede 30 dias');
select ok((select expires_at<=((current_date+21)::timestamp at time zone 'UTC') from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051'),'validade é limitada ao fim da campanha');
select ok(public.public_friend_voucher_context(encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'))->>'gift'='Escova de boas-vindas','link público retorna o mimo e o estabelecimento correto');
select ok(jsonb_array_length(public.public_friend_available_slots(encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),'e3000000-0000-4000-8000-000000000021',null,(date_trunc('week',current_date+interval '14 days')::date+7)))>0,'vale consulta horários reais da agenda');

create temporary table e3_booking_one as
select public.public_friend_create_booking(
 encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),
 'e3000000-0000-4000-8000-000000000021',null,
 (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '10:00') at time zone 'UTC'),
 'Amiga Nova E3','61999990001',true,false,false,false,'E3-BOOKING-NEW-CLIENT-001',null,null
) as result;
select ok((select result ? 'bookingReference' from e3_booking_one),'amiga agenda a primeira visita');
select ok((select (result->>'newCustomerConversion')::boolean from e3_booking_one),'nova cliente é contabilizada como conversão');
select is((select count(*)::integer from public.customers where business_id='e3000000-0000-4000-8000-000000000010' and phone='5561999990001'),1,'amiga vira cliente no CRM do estabelecimento');
select is((select count(*)::integer from public.loyalty_memberships where business_id='e3000000-0000-4000-8000-000000000010' and customer_id=(select referred_customer_id from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051')),0,'sem consentimento explícito não cria adesão à fidelidade');
select is((select decision from public.customer_privacy_events where appointment_id=(select reserved_appointment_id from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051') and purpose='loyalty_program'),'declined','consentimento de fidelidade fica registrado separadamente');
select is((select status from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051'),'redeemed','vale é consumido no primeiro agendamento');
select ok((select reserved_appointment_id is not null and referred_customer_id is not null from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000051'),'vale vincula appointment e cliente');
select is((select count(*)::integer from public.calendar_reservations where business_id='e3000000-0000-4000-8000-000000000010' and status='active'),1,'reserva real da agenda é persistida');
select is((public.public_friend_create_booking(
 encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),
 'e3000000-0000-4000-8000-000000000021',null,
 (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '10:00') at time zone 'UTC'),
 'Amiga Nova E3','61999990001',true,false,false,false,'E3-BOOKING-NEW-CLIENT-001',null,null))->>'bookingReference',
 (select result->>'bookingReference' from e3_booking_one),'retry idempotente retorna a reserva original');
select is((public.public_friend_create_booking(
 encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),'e3000000-0000-4000-8000-000000000021',null,
 (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '11:00') at time zone 'UTC'),
 'Outra amiga','61999990003',true,false,false,false,'E3-BOOKING-DUPLICATE-002',null,null))->>'error',
 'friend_voucher_unavailable','segunda utilização do vale é bloqueada');

create temporary table e3_booking_existing as
select public.public_friend_create_booking(
 encode(extensions.digest(convert_to((select existing_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),
 'e3000000-0000-4000-8000-000000000021',null,
 (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '11:00') at time zone 'UTC'),
 'Amiga já cadastrada','61999990002',true,false,false,false,'E3-BOOKING-EXISTING-001',null,null
) as result;
select ok((select result ? 'bookingReference' from e3_booking_existing),'cliente existente pode agendar a visita');
select is((select (result->>'newCustomerConversion')::boolean from e3_booking_existing),false,'cliente já existente não conta como conversão nova');
select is((select converted_new_customer from public.digital_friend_vouchers where envelope_id='e3000000-0000-4000-8000-000000000052'),false,'voucher registra conversão não nova');

select ok((public.public_friend_voucher_context(encode(extensions.digest(convert_to((select consent_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'))->'loyaltyProgram'->>'active')='true','contexto informa fidelidade opcional separada');
select ok((public.public_friend_create_booking(
 encode(extensions.digest(convert_to((select consent_friend_token from e3_tokens),'UTF8'),'sha256'),'hex'),
 'e3000000-0000-4000-8000-000000000021',null,
 (((date_trunc('week',current_date+interval '14 days')::date+7)::timestamp+time '12:00') at time zone 'UTC'),
 'Amiga com consentimento','61999990004',true,true,false,false,'E3-BOOKING-LOYALTY-001',repeat('9',64),now()+interval '90 days'
 )->>'loyaltyMembershipId') is not null,'adesão só é criada quando a amiga autoriza');
select is((select count(*)::integer from public.loyalty_memberships where business_id='e3000000-0000-4000-8000-000000000010'),1,'somente a amiga que consentiu recebe membership');

select ok(public.public_friend_voucher_context(encode(extensions.digest(convert_to((select new_friend_token from e3_tokens),'UTF8'),'sha256'),'hex')) is null,'vale consumido não pode ser aberto novamente');
select is(public.public_friend_voucher_context(repeat('0',64)),null,'token desconhecido não atravessa isolamento de tenant');

select * from finish();
reset role;
rollback;
