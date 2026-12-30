begin;
select plan(48);

select has_table('public','digital_envelope_campaigns','campanhas existem');
select has_table('public','digital_envelope_campaign_services','serviços elegíveis existem');
select has_table('public','digital_envelopes','envelopes individuais existem');
select has_table('public','digital_friend_vouchers','vales únicos de amigas existem');
select ok((select relrowsecurity from pg_class where oid='public.digital_envelope_campaigns'::regclass),'RLS ativo nas campanhas');
select ok((select relrowsecurity from pg_class where oid='public.digital_envelope_campaign_services'::regclass),'RLS ativo nos serviços elegíveis');
select ok((select relrowsecurity from pg_class where oid='public.digital_envelopes'::regclass),'RLS ativo nos envelopes');
select ok((select relrowsecurity from pg_class where oid='public.digital_friend_vouchers'::regclass),'RLS ativo nos vales');
select ok(not has_table_privilege('anon','public.digital_envelope_campaigns','SELECT'),'anon não lê campanhas');
select ok(has_table_privilege('authenticated','public.digital_envelope_campaigns','SELECT'),'autenticado recebe leitura de campanhas sujeita a RLS');
select ok(not has_table_privilege('authenticated','public.digital_envelope_campaigns','INSERT'),'browser não cria campanhas diretamente');
select ok(not has_table_privilege('authenticated','public.digital_envelopes','SELECT'),'browser não lê hashes de envelopes');
select ok(not has_table_privilege('authenticated','public.digital_friend_vouchers','SELECT'),'browser não lê hashes de vales');
select has_function('public','create_digital_envelope_campaign',array['uuid','text','date','date','integer','text','text','uuid[]'],'RPC cria campanha');
select has_function('public','activate_digital_envelope_campaign',array['uuid'],'RPC ativa campanha e emite envelopes');
select has_function('public','rotate_digital_envelope_token',array['uuid'],'RPC permite rotação segura do QR lacrado');
select ok(has_function_privilege('authenticated','public.create_digital_envelope_campaign(uuid,text,date,date,integer,text,text,uuid[])','EXECUTE'),'autenticado pode solicitar criação com validação owner');
select ok(not has_function_privilege('anon','public.create_digital_envelope_campaign(uuid,text,date,date,integer,text,text,uuid[])','EXECUTE'),'anon não cria campanhas');
select ok(exists(select 1 from information_schema.columns where table_schema='public' and table_name='subscription_plans' and column_name='limits'),'catálogo tem limites por plano');
select ok((select features @> '{"digital_envelopes":true}'::jsonb from public.subscription_plans where code='profissional'),'Profissional inclui Laço Digital');
select ok(not (select features @> '{"digital_envelopes":true}'::jsonb from public.subscription_plans where code='essencial'),'Essencial não libera jornada sem agenda/QR');

insert into auth.users(id,email,raw_user_meta_data) values
 ('e1000000-0000-4000-8000-000000000001','envelope-owner-a@example.test','{"full_name":"Envelope Owner A"}'),
 ('e1000000-0000-4000-8000-000000000002','envelope-owner-b@example.test','{"full_name":"Envelope Owner B"}'),
 ('e1000000-0000-4000-8000-000000000003','envelope-member-a@example.test','{"full_name":"Envelope Member A"}');
insert into public.businesses(id,name,slug,created_by) values
 ('e1000000-0000-4000-8000-000000000010','Envelope Tenant A','envelope-tenant-a','e1000000-0000-4000-8000-000000000001'),
 ('e1000000-0000-4000-8000-000000000011','Envelope Tenant B','envelope-tenant-b','e1000000-0000-4000-8000-000000000002');
insert into public.business_members(business_id,user_id,role) values
 ('e1000000-0000-4000-8000-000000000010','e1000000-0000-4000-8000-000000000001','owner'),
 ('e1000000-0000-4000-8000-000000000010','e1000000-0000-4000-8000-000000000003','member'),
 ('e1000000-0000-4000-8000-000000000011','e1000000-0000-4000-8000-000000000002','owner');
insert into public.services(id,business_id,name,duration_minutes,price,is_active) values
 ('e1000000-0000-4000-8000-000000000021','e1000000-0000-4000-8000-000000000010','Serviço pago A',45,75,true),
 ('e1000000-0000-4000-8000-000000000022','e1000000-0000-4000-8000-000000000010','Serviço gratuito A',30,0,true),
 ('e1000000-0000-4000-8000-000000000023','e1000000-0000-4000-8000-000000000011','Serviço pago B',60,100,true);
insert into public.business_subscriptions(
 business_id,plan_code,status,amount_cents,trial_started_at,trial_ends_at,
 current_period_starts_at,current_period_ends_at,created_by
) values
 ('e1000000-0000-4000-8000-000000000010','profissional','trial',9990,now(),now()+interval '14 days',now(),now()+interval '14 days','e1000000-0000-4000-8000-000000000001'),
 ('e1000000-0000-4000-8000-000000000011','essencial','trial',4990,now(),now()+interval '14 days',now(),now()+interval '14 days','e1000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Campanha teste E1',current_date,current_date+20,10,
  'Hidratação de mãos','Design de sobrancelhas',
  array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 'owner cria rascunho com serviço pago'
);
reset role;

select is((select count(*)::integer from public.digital_envelope_campaigns where business_id='e1000000-0000-4000-8000-000000000010'),1,'campanha fica no tenant A');
select is((select count(*)::integer from public.digital_envelope_campaign_services where business_id='e1000000-0000-4000-8000-000000000010'),1,'serviço elegível fica vinculado ao tenant');
set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.activate_digital_envelope_campaign((select id from public.digital_envelope_campaigns where name='Campanha teste E1'))$$,
 'owner ativa campanha dentro da cota do Profissional'
);
reset role;

select is((select status from public.digital_envelope_campaigns where name='Campanha teste E1'),'active','campanha atual inicia ativa');
select is((select count(*)::integer from public.digital_envelopes where campaign_id=(select id from public.digital_envelope_campaigns where name='Campanha teste E1')),10,'emite exatamente a quantidade configurada');
select is((select count(*)::integer from public.digital_friend_vouchers where campaign_id=(select id from public.digital_envelope_campaigns where name='Campanha teste E1')),10,'cria um vale único reservado por envelope');
select ok((select bool_and(token_hash ~ '^[a-f0-9]{64}$') from public.digital_envelopes),'envelopes persistem hashes SHA-256');
select ok((select count(distinct token_hash)=count(*) from public.digital_friend_vouchers),'hashes de vales são únicos');
select ok(exists(select 1 from pg_indexes where schemaname='public' and indexname='digital_envelopes_one_claim_per_customer_campaign_uidx'),'uma cliente não reivindica dois envelopes na campanha');
select ok(exists(select 1 from pg_indexes where schemaname='public' and indexname='digital_friend_vouchers_one_customer_per_campaign_uidx'),'uma amiga não consome dois vales na campanha');
select ok(exists(select 1 from public.audit_events where entity_type='digital_envelope_campaign' and action='digital_envelope_campaign_created'),'criação da campanha é auditada');

create temporary table e1_test_envelope_ids(id uuid);
insert into e1_test_envelope_ids(id) select id from public.digital_envelopes where campaign_id=(select id from public.digital_envelope_campaigns where name='Campanha teste E1') order by envelope_number limit 1;
grant select on e1_test_envelope_ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select ok(public.rotate_digital_envelope_token((select id from e1_test_envelope_ids)) ~ '^[a-f0-9]{64}
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Campanha excedente',current_date,current_date+10,1,
  'Hidratação de mãos','Design de sobrancelhas',
  array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 'rascunho excedente pode ser preparado sem ativar'
);
select throws_ok(
 $$select public.activate_digital_envelope_campaign((select id from public.digital_envelope_campaigns where name='Campanha excedente'))$$,
 'P0001','digital_envelope_plan_limit_reached','limite de uma campanha ativa no Profissional é imposto no servidor'
);
reset role;
select is((select status from public.digital_envelope_campaigns where name='Campanha excedente'),'draft','campanha excedente permanece em rascunho');

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Campanha membro',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 '42501','digital_envelope_owner_required','membro comum não cria campanha'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Serviço de outro tenant',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000023'::uuid]
 )$$,
 'P0001','active_paid_services_required','serviço de outro tenant não qualifica'
);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Serviço gratuito',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000022'::uuid]
 )$$,
 'P0001','active_paid_services_required','serviço gratuito não qualifica'
);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Sem descontos',current_date,current_date+10,1,
  '10% de desconto','Mimo B',array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 'P0001','invalid_digital_envelope_campaign','descrição de mimo não aceita desconto'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000011','Campanha Essencial',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000023'::uuid]
 )$$,
 'owner Essencial pode preparar rascunho'
);
select throws_ok(
 $$select public.activate_digital_envelope_campaign((select id from public.digital_envelope_campaigns where name='Campanha Essencial'))$$,
 'P0001','digital_envelope_plan_required','Essencial não ativa campanha sem agenda e QR'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from public.digital_envelope_campaigns),2,'owner A só enxerga suas campanhas');
select ok(not has_table_privilege('authenticated','public.digital_envelopes','UPDATE'),'browser não atualiza envelopes diretamente');
select ok(not has_table_privilege('authenticated','public.digital_friend_vouchers','INSERT'),'browser não emite vales diretamente');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.digital_envelope_campaigns),1,'owner B só enxerga campanha do próprio tenant');
reset role;

select ok(not has_function_privilege('anon','public.activate_digital_envelope_campaign(uuid)','EXECUTE'),'anon não ativa campanha');
select * from finish();
rollback;
,'rotação retorna token opaco uma única vez');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Campanha excedente',current_date,current_date+10,1,
  'Hidratação de mãos','Design de sobrancelhas',
  array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 'rascunho excedente pode ser preparado sem ativar'
);
select throws_ok(
 $$select public.activate_digital_envelope_campaign((select id from public.digital_envelope_campaigns where name='Campanha excedente'))$$,
 'P0001','digital_envelope_plan_limit_reached','limite de uma campanha ativa no Profissional é imposto no servidor'
);
reset role;
select is((select status from public.digital_envelope_campaigns where name='Campanha excedente'),'draft','campanha excedente permanece em rascunho');

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Campanha membro',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 '42501','digital_envelope_owner_required','membro comum não cria campanha'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Serviço de outro tenant',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000023'::uuid]
 )$$,
 'P0001','active_paid_services_required','serviço de outro tenant não qualifica'
);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Serviço gratuito',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000022'::uuid]
 )$$,
 'P0001','active_paid_services_required','serviço gratuito não qualifica'
);
select throws_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000010','Sem descontos',current_date,current_date+10,1,
  '10% de desconto','Mimo B',array['e1000000-0000-4000-8000-000000000021'::uuid]
 )$$,
 'P0001','invalid_digital_envelope_campaign','descrição de mimo não aceita desconto'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_digital_envelope_campaign(
  'e1000000-0000-4000-8000-000000000011','Campanha Essencial',current_date,current_date+10,1,
  'Mimo A','Mimo B',array['e1000000-0000-4000-8000-000000000023'::uuid]
 )$$,
 'owner Essencial pode preparar rascunho'
);
select throws_ok(
 $$select public.activate_digital_envelope_campaign((select id from public.digital_envelope_campaigns where name='Campanha Essencial'))$$,
 'P0001','digital_envelope_plan_required','Essencial não ativa campanha sem agenda e QR'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from public.digital_envelope_campaigns),2,'owner A só enxerga suas campanhas');
select ok(not has_table_privilege('authenticated','public.digital_envelopes','UPDATE'),'browser não atualiza envelopes diretamente');
select ok(not has_table_privilege('authenticated','public.digital_friend_vouchers','INSERT'),'browser não emite vales diretamente');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.digital_envelope_campaigns),1,'owner B só enxerga campanha do próprio tenant');
reset role;

select ok(not has_function_privilege('anon','public.activate_digital_envelope_campaign(uuid)','EXECUTE'),'anon não ativa campanha');
select * from finish();
rollback;
