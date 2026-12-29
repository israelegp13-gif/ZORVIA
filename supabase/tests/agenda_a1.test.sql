begin;
select plan(30);

select has_table('public','appointments','tabela appointments existe');
select has_table('public','calendar_reservations','fonte de ocupação existe');
select has_table('public','walk_in_queue','fila de chegada existe');
select has_table('public','professional_business_hours','ajuste de expediente por profissional existe');

select ok((select relrowsecurity from pg_class where oid='public.appointments'::regclass),'RLS ativo em appointments');
select ok((select relrowsecurity from pg_class where oid='public.calendar_reservations'::regclass),'RLS ativo em calendar_reservations');
select ok((select relrowsecurity from pg_class where oid='public.walk_in_queue'::regclass),'RLS ativo em walk_in_queue');
select ok((select relrowsecurity from pg_class where oid='public.professional_business_hours'::regclass),'RLS ativo em professional_business_hours');
select ok(not has_table_privilege('anon','public.appointments','SELECT'),'anon não lê appointments');
select ok(not has_table_privilege('anon','public.calendar_reservations','SELECT'),'anon não lê ocupação');
select ok(not has_table_privilege('anon','public.walk_in_queue','SELECT'),'anon não lê fila');
select ok(not has_table_privilege('authenticated','public.appointments','INSERT'),'escrita direta em appointments fica fechada até a RPC transacional');
select ok(not has_table_privilege('authenticated','public.calendar_reservations','INSERT'),'escrita direta em ocupação fica fechada até a RPC transacional');
select ok(not has_table_privilege('authenticated','public.walk_in_queue','INSERT'),'escrita direta em fila fica fechada até a RPC transacional');

insert into auth.users (id,email,raw_user_meta_data) values
 ('91000000-0000-4000-8000-000000000001','agenda-owner-a@example.test','{"full_name":"Agenda Owner A"}'),
 ('92000000-0000-4000-8000-000000000001','agenda-owner-b@example.test','{"full_name":"Agenda Owner B"}');
insert into public.businesses (id,name,slug,created_by) values
 ('a9100000-0000-4000-8000-000000000001','Agenda Tenant A','agenda-tenant-a','91000000-0000-4000-8000-000000000001'),
 ('b9200000-0000-4000-8000-000000000001','Agenda Tenant B','agenda-tenant-b','92000000-0000-4000-8000-000000000001');
insert into public.business_members (business_id,user_id,role) values
 ('a9100000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','owner'),
 ('b9200000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','owner');
insert into public.customers (id,business_id,full_name) values
 ('a9100000-0000-4000-8000-000000000011','a9100000-0000-4000-8000-000000000001','Cliente A'),
 ('b9200000-0000-4000-8000-000000000011','b9200000-0000-4000-8000-000000000001','Cliente B');
insert into public.services (id,business_id,name,duration_minutes,price) values
 ('a9100000-0000-4000-8000-000000000021','a9100000-0000-4000-8000-000000000001','Serviço A',60,80),
 ('b9200000-0000-4000-8000-000000000021','b9200000-0000-4000-8000-000000000001','Serviço B',60,90);
insert into public.professionals (id,business_id,display_name) values
 ('a9100000-0000-4000-8000-000000000031','a9100000-0000-4000-8000-000000000001','Profissional A'),
 ('b9200000-0000-4000-8000-000000000031','b9200000-0000-4000-8000-000000000001','Profissional B');

insert into public.appointments (
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
) values (
 'a9100000-0000-4000-8000-000000000041','a9100000-0000-4000-8000-000000000001',
 'a9100000-0000-4000-8000-000000000011','a9100000-0000-4000-8000-000000000021',
 'a9100000-0000-4000-8000-000000000031','2030-01-10 10:00+00','2030-01-10 11:00+00',
 'Serviço A',60,80,'Profissional A'
);
insert into public.calendar_reservations (
 business_id,professional_id,appointment_id,reservation_type,starts_at,ends_at
) values (
 'a9100000-0000-4000-8000-000000000001','a9100000-0000-4000-8000-000000000031',
 'a9100000-0000-4000-8000-000000000041','appointment',
 '2030-01-10 10:00+00','2030-01-10 11:00+00'
);

select throws_ok(
 $$$insert into public.calendar_reservations (business_id,professional_id,reservation_type,starts_at,ends_at,block_reason)
   values ('a9100000-0000-4000-8000-000000000001','a9100000-0000-4000-8000-000000000031','block',
   '2030-01-10 10:30+00','2030-01-10 11:30+00','Bloqueio conflitante')$$,
 '23P01',null,'bloqueio não pode sobrepor agendamento ativo'
);
select lives_ok(
 $$$insert into public.calendar_reservations (business_id,professional_id,reservation_type,starts_at,ends_at,block_reason)
   values ('a9100000-0000-4000-8000-000000000001','a9100000-0000-4000-8000-000000000031','block',
   '2030-01-10 11:00+00','2030-01-10 12:00+00','Faixa adjacente')$$,
 'faixas adjacentes [) são permitidas'
);
select throws_ok(
 $$$insert into public.appointments (
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
 ) values (
 'a9100000-0000-4000-8000-000000000042','a9100000-0000-4000-8000-000000000001',
 'b9200000-0000-4000-8000-000000000011','a9100000-0000-4000-8000-000000000021',
 'a9100000-0000-4000-8000-000000000031','2030-01-11 10:00+00','2030-01-11 11:00+00',
 'Serviço A',60,80,'Profissional A')$$,
 '23503',null,'FK composta bloqueia cliente de outro estabelecimento'
);

select throws_ok(
 $$insert into public.appointments (
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
 ) values (
 'a9100000-0000-4000-8000-000000000043','a9100000-0000-4000-8000-000000000001',
 'a9100000-0000-4000-8000-000000000011','b9200000-0000-4000-8000-000000000021',
 'a9100000-0000-4000-8000-000000000031','2030-01-11 10:00+00','2030-01-11 11:00+00',
 'Serviço B',60,90,'Profissional A')$$,
 '23503',null,'FK composta bloqueia serviço de outro estabelecimento'
);
select throws_ok(
 $$insert into public.appointments (
 id,business_id,customer_id,service_id,professional_id,starts_at,ends_at,
 service_name_snapshot,duration_minutes_snapshot,price_snapshot,professional_name_snapshot
 ) values (
 'a9100000-0000-4000-8000-000000000044','a9100000-0000-4000-8000-000000000001',
 'a9100000-0000-4000-8000-000000000011','a9100000-0000-4000-8000-000000000021',
 'b9200000-0000-4000-8000-000000000031','2030-01-11 10:00+00','2030-01-11 11:00+00',
 'Serviço A',60,80,'Profissional B')$$,
 '23503',null,'FK composta bloqueia profissional de outro estabelecimento'
);

insert into public.walk_in_queue (
 id,business_id,customer_id,service_id,queue_date,position
) values (
 'a9100000-0000-4000-8000-000000000051','a9100000-0000-4000-8000-000000000001',
 'a9100000-0000-4000-8000-000000000011','a9100000-0000-4000-8000-000000000021',
 '2030-01-10',1
);
select lives_ok(
 $$update public.walk_in_queue set status='accepted' where id='a9100000-0000-4000-8000-000000000051'$$,
 'fila permite transição waiting_validation -> accepted'
);
select ok(
 (select validated_at is not null from public.walk_in_queue where id='a9100000-0000-4000-8000-000000000051'),
 'validação registra timestamp automaticamente'
);
select throws_ok(
 $$update public.walk_in_queue set status='waiting_validation' where id='a9100000-0000-4000-8000-000000000051'$$,
 '23514',null,'fila não permite reabrir estado anterior'
);

select lives_ok(
 $$update public.appointments set status='checked_in' where id='a9100000-0000-4000-8000-000000000041'$$,
 'agendamento permite confirmed -> checked_in'
);
select throws_ok(
 $$update public.appointments set status='confirmed' where id='a9100000-0000-4000-8000-000000000041'$$,
 '23514',null,'agendamento não permite regressão de status'
);
select lives_ok(
 $$update public.appointments set status='cancelled',cancelled_at=now(),cancellation_reason='Cliente solicitou cancelamento'
   where id='a9100000-0000-4000-8000-000000000041'$$,
 'agendamento checked_in pode ser cancelado com motivo'
);
select is(
 (select status from public.calendar_reservations where appointment_id='a9100000-0000-4000-8000-000000000041'),
 'released','cancelamento libera a faixa na mesma transação'
);
select lives_ok(
 $$insert into public.calendar_reservations (business_id,professional_id,reservation_type,starts_at,ends_at,block_reason)
   values ('a9100000-0000-4000-8000-000000000001','a9100000-0000-4000-8000-000000000031','block',
   '2030-01-10 10:00+00','2030-01-10 11:00+00','Faixa liberada após cancelamento')$$,
 'faixa cancelada pode ser ocupada novamente'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(
 (select count(*)::integer from public.appointments where business_id='b9200000-0000-4000-8000-000000000001'),
 0,'RLS não revela agendamentos de outro estabelecimento'
);
select is(
 (select count(*)::integer from public.walk_in_queue where business_id='b9200000-0000-4000-8000-000000000001'),
 0,'RLS não revela fila de outro estabelecimento'
);
select throws_ok(
 $$$insert into public.walk_in_queue (business_id,customer_id,service_id,queue_date,position)
 values ('b9200000-0000-4000-8000-000000000001','b9200000-0000-4000-8000-000000000011',
 'b9200000-0000-4000-8000-000000000021','2030-01-10',2)$$,
 '42501',null,'RLS bloqueia escrita no tenant alheio'
);

select * from finish();
rollback;
