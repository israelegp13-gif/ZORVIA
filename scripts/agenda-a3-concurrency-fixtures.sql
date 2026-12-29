-- Fixture isolada para concorrência da RPC pública A3. Removida pelo banco efêmero ao fim do job.
insert into auth.users(id,email,raw_user_meta_data) values
 ('c9300000-0000-4000-8000-000000000101','a3-race-owner@example.test','{"full_name":"A3 Race Owner"}')
on conflict (id) do nothing;
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('c9300000-0000-4000-8000-000000000001','A3 Race Test','a3-race-test','c9300000-0000-4000-8000-000000000101','UTC')
on conflict (id) do nothing;
insert into public.business_members(business_id,user_id,role) values
 ('c9300000-0000-4000-8000-000000000001','c9300000-0000-4000-8000-000000000101','owner')
on conflict do nothing;
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('c9300000-0000-4000-8000-000000000021','c9300000-0000-4000-8000-000000000001','A3 Race Service',60,50,true)
on conflict (id) do nothing;
insert into public.professionals(id,business_id,display_name,is_active) values
 ('c9300000-0000-4000-8000-000000000031','c9300000-0000-4000-8000-000000000001','A3 Race Professional',true)
on conflict (id) do nothing;
insert into public.business_hours(business_id,day_of_week,opens_at,closes_at,is_closed) values
 ('c9300000-0000-4000-8000-000000000001',1,'09:00','18:00',false)
on conflict (business_id,day_of_week) do update set opens_at=excluded.opens_at,closes_at=excluded.closes_at,is_closed=false;
insert into public.business_entry_links(business_id,token_hash,created_by) values
 ('c9300000-0000-4000-8000-000000000001',repeat('c',64),'c9300000-0000-4000-8000-000000000101')
on conflict (token_hash) do nothing;
