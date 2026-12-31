begin;
select plan(6);

insert into auth.users(id,email,raw_user_meta_data) values
 ('b2000000-0000-4000-8000-000000000001','billing-read-owner@example.test','{"full_name":"Billing Read Owner"}'),
 ('b2000000-0000-4000-8000-000000000002','billing-read-admin@example.test','{"full_name":"Billing Read Admin"}');
insert into public.businesses(id,name,slug,created_by) values
 ('b2000000-0000-4000-8000-000000000010','Billing Read Test','billing-read-test','b2000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('b2000000-0000-4000-8000-000000000010','b2000000-0000-4000-8000-000000000001','owner'),
 ('b2000000-0000-4000-8000-000000000010','b2000000-0000-4000-8000-000000000002','admin');

set local role service_role;
select ok(has_table_privilege(current_user,'public.business_members','SELECT'),'service_role possui SELECT em business_members');
select ok(not has_table_privilege(current_user,'public.business_members','INSERT'),'service_role não possui INSERT em business_members');
select ok(not has_table_privilege(current_user,'public.business_members','UPDATE'),'service_role não possui UPDATE em business_members');
select ok(not has_table_privilege(current_user,'public.business_members','DELETE'),'service_role não possui DELETE em business_members');
select is((select role from public.business_members where business_id='b2000000-0000-4000-8000-000000000010' and user_id='b2000000-0000-4000-8000-000000000001'),'owner','service_role consegue ler vínculo owner');
select is((select role from public.business_members where business_id='b2000000-0000-4000-8000-000000000010' and user_id='b2000000-0000-4000-8000-000000000002'),'admin','service_role consegue ler vínculo admin');

select * from finish();
rollback;
