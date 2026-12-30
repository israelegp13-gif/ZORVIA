-- Fixtures isoladas para test-agenda-concurrency.sh; usadas apenas no Postgres local do CI.
insert into auth.users (id,email,raw_user_meta_data)
values ('93000000-0000-4000-8000-000000000001','agenda-race@example.test','{"full_name":"Agenda Race"}');
insert into public.businesses (id,name,slug,created_by)
values ('d9300000-0000-4000-8000-000000000001','Agenda Race','agenda-race-test','93000000-0000-4000-8000-000000000001');
insert into public.business_members (business_id,user_id,role)
values ('d9300000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001','owner');
insert into public.professionals (id,business_id,display_name)
values ('d9300000-0000-4000-8000-000000000031','d9300000-0000-4000-8000-000000000001','Race Professional');
