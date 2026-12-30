insert into auth.users(id,email,raw_user_meta_data) values
 ('e3900000-0000-4000-8000-000000000001','e3-concurrency@example.test','{"full_name":"E3 Concurrency"}')
 on conflict (id) do nothing;
insert into public.businesses(id,name,slug,created_by,timezone) values
 ('e3900000-0000-4000-8000-000000000010','E3 Concurrency Tenant','e3-concurrency-tenant','e3900000-0000-4000-8000-000000000001','UTC')
 on conflict (id) do nothing;
insert into public.business_members(business_id,user_id,role) values
 ('e3900000-0000-4000-8000-000000000010','e3900000-0000-4000-8000-000000000001','owner')
 on conflict do nothing;
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('e3900000-0000-4000-8000-000000000021','e3900000-0000-4000-8000-000000000010','Serviço concorrência E3',30,50,true)
 on conflict (id) do nothing;
insert into public.professionals(id,business_id,display_name,is_active) values
 ('e3900000-0000-4000-8000-000000000031','e3900000-0000-4000-8000-000000000010','Profissional concorrência E3',true)
 on conflict (id) do nothing;
insert into public.business_hours(business_id,day_of_week,opens_at,closes_at,is_closed) values
 ('e3900000-0000-4000-8000-000000000010',1,'09:00','18:00',false)
 on conflict (business_id,day_of_week) do update set opens_at=excluded.opens_at,closes_at=excluded.closes_at,is_closed=false;
insert into public.digital_envelope_campaigns(id,business_id,name,starts_on,ends_on,quantity_total,customer_gift,friend_gift,status,created_by,activated_at) values
 ('e3900000-0000-4000-8000-000000000041','e3900000-0000-4000-8000-000000000010','E3 concorrência',current_date,current_date+30,1,'Mimo cliente','Mimo amiga','active','e3900000-0000-4000-8000-000000000001',now())
 on conflict (id) do nothing;
insert into public.digital_envelope_campaign_services(business_id,campaign_id,service_id) values
 ('e3900000-0000-4000-8000-000000000010','e3900000-0000-4000-8000-000000000041','e3900000-0000-4000-8000-000000000021')
 on conflict do nothing;
insert into public.digital_envelopes(id,business_id,campaign_id,envelope_number,token_hash,status) values
 ('e3900000-0000-4000-8000-000000000051','e3900000-0000-4000-8000-000000000010','e3900000-0000-4000-8000-000000000041',1,repeat('a',64),'sealed')
 on conflict (id) do nothing;
insert into public.digital_friend_vouchers(business_id,campaign_id,envelope_id,token_hash) values
 ('e3900000-0000-4000-8000-000000000010','e3900000-0000-4000-8000-000000000041','e3900000-0000-4000-8000-000000000051',repeat('b',64))
 on conflict (business_id,envelope_id) do nothing;
