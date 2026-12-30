begin;
select plan(21);
select has_function('public','staff_create_appointment',array['uuid','uuid','uuid','uuid','timestamp with time zone','text'],'RPC de criação existe');
select has_function('public','staff_reschedule_appointment',array['uuid','uuid','uuid','uuid','timestamp with time zone'],'RPC de remarcação existe');
select has_function('public','staff_cancel_appointment',array['uuid','uuid','text'],'RPC de cancelamento existe');
select has_function('public','staff_create_calendar_block',array['uuid','uuid','timestamp with time zone','timestamp with time zone','text'],'RPC de bloqueio existe');
select has_function('public','staff_release_calendar_block',array['uuid','uuid'],'RPC de liberação existe');

insert into auth.users(id,email,raw_user_meta_data) values
 ('a4400000-0000-4000-8000-000000000001','a4-owner@example.test','{"full_name":"A4 Owner"}'),
 ('a4400000-0000-4000-8000-000000000002','a4-member@example.test','{"full_name":"A4 Member"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a4400000-0000-4000-8000-000000000010','A4 Tenant','a4-tenant','a4400000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000001','owner'),
 ('a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000002','member');
insert into public.customers(id,business_id,full_name) values
 ('a4400000-0000-4000-8000-000000000011','a4400000-0000-4000-8000-000000000010','Cliente A4');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('a4400000-0000-4000-8000-000000000021','a4400000-0000-4000-8000-000000000010','Serviço 60',60,50,true),
 ('a4400000-0000-4000-8000-000000000022','a4400000-0000-4000-8000-000000000010','Serviço 90',90,80,true);
insert into public.professionals(id,business_id,display_name,is_active) values
 ('a4400000-0000-4000-8000-000000000031','a4400000-0000-4000-8000-000000000010','Profissional A4',true);

set local role authenticated;
select set_config('request.jwt.claim.sub','a4400000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a4400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select set_config('test.a4.created_appointment_id', public.staff_create_appointment(
 'a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000011',
 'a4400000-0000-4000-8000-000000000021','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 10:00+00','Criado via A4')::text, true);
select is(
 (select duration_minutes_snapshot from public.appointments
  where id = current_setting('test.a4.created_appointment_id')::uuid),
 60,'criação calcula duração a partir do serviço');
select is(
 (select count(*)::integer from public.calendar_reservations
  where appointment_id=(select id from public.appointments where starts_at='2030-02-04 10:00+00' and business_id='a4400000-0000-4000-8000-000000000010')),
 1,'criação grava reserva pareada na mesma transação');
select throws_ok(
 $$select public.staff_create_appointment(
 'a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000011',
 'a4400000-0000-4000-8000-000000000021','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 10:30+00','Conflito')$$,
 '23P01', 'agenda_slot_unavailable','criação conflitante é rejeitada pela constraint de exclusão');
select lives_ok(
 $$select public.staff_reschedule_appointment(
 'a4400000-0000-4000-8000-000000000010',
 (select id from public.appointments where starts_at='2030-02-04 10:00+00' and business_id='a4400000-0000-4000-8000-000000000010'),
 'a4400000-0000-4000-8000-000000000022','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 12:00+00')$$,
 'remarcação aceita nova faixa livre e serviço de 90 min');
select is(
 (select duration_minutes_snapshot from public.appointments where starts_at='2030-02-04 12:00+00' and business_id='a4400000-0000-4000-8000-000000000010'),
 90,'remarcação atualiza duração do snapshot');
select is(
 (select ends_at from public.calendar_reservations where appointment_id=(select id from public.appointments where starts_at='2030-02-04 12:00+00' and business_id='a4400000-0000-4000-8000-000000000010')),
 '2030-02-04 13:30+00'::timestamptz,'remarcação mantém reserva e appointment sincronizados');
select throws_ok(
 $$select public.staff_create_calendar_block(
 'a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 12:30+00','2030-02-04 13:00+00','Bloqueio conflitante')$$,
 '23P01','agenda_slot_unavailable','bloqueio não sobrepõe atendimento ativo');
select lives_ok(
 $$select public.staff_create_calendar_block(
 'a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 14:00+00','2030-02-04 15:00+00','Pausa administrativa')$$,
 'bloqueio é criado quando a faixa está livre');
select throws_ok(
 $$select public.staff_reschedule_appointment(
 'a4400000-0000-4000-8000-000000000010',
 (select id from public.appointments where starts_at='2030-02-04 12:00+00' and business_id='a4400000-0000-4000-8000-000000000010'),
 'a4400000-0000-4000-8000-000000000022','a4400000-0000-4000-8000-000000000031',
 '2030-02-04 14:30+00')$$,
 '23P01','agenda_slot_unavailable','remarcação também respeita bloqueios ativos');
select is(
 (select reservation_type from public.calendar_reservations where starts_at='2030-02-04 14:00+00' and business_id='a4400000-0000-4000-8000-000000000010'),
 'block','bloqueio usa a mesma fonte de ocupação');
select lives_ok(
 $$select public.staff_release_calendar_block(
 'a4400000-0000-4000-8000-000000000010',
 (select id from public.calendar_reservations where starts_at='2030-02-04 14:00+00' and business_id='a4400000-0000-4000-8000-000000000010' and reservation_type='block'))$$,
 'bloqueio pode ser liberado');
select is(
 (select status from public.calendar_reservations where starts_at='2030-02-04 14:00+00' and business_id='a4400000-0000-4000-8000-000000000010' and reservation_type='block'),
 'released','liberação mantém histórico e libera a faixa');

select lives_ok(
 $$select public.staff_cancel_appointment(
 'a4400000-0000-4000-8000-000000000010',
 (select id from public.appointments where starts_at='2030-02-04 12:00+00' and business_id='a4400000-0000-4000-8000-000000000010'),
 'Cancelamento administrativo')$$,
 'cancelamento administrativo é concluído');
select is(
 (select status from public.calendar_reservations where starts_at='2030-02-04 12:00+00' and business_id='a4400000-0000-4000-8000-000000000010' and reservation_type='appointment'),
 'released','cancelamento libera ocupação via trigger A1');

select set_config('request.jwt.claim.sub','a4400000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a4400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok(
 $$select public.staff_create_appointment(
 'a4400000-0000-4000-8000-000000000010','a4400000-0000-4000-8000-000000000011',
 'a4400000-0000-4000-8000-000000000021','a4400000-0000-4000-8000-000000000031',
 '2030-02-05 10:00+00','Sem papel')$$,
 '42501','agenda_manager_required','membro comum não pode operar a agenda administrativa');
select ok(not has_function_privilege('anon','public.staff_create_appointment(uuid,uuid,uuid,uuid,timestamptz,text)','EXECUTE'),
 'anon não executa RPC administrativa');

select * from finish();
rollback;
