begin;
select plan(22);
select has_table('public','business_entry_links','tabela de QR existe');
select ok((select relrowsecurity from pg_class where oid='public.business_entry_links'::regclass),'RLS habilitado no QR');
select ok(not has_table_privilege('anon','public.business_entry_links','SELECT'),'anon não lê tokens');
select ok(not has_table_privilege('authenticated','public.business_entry_links','SELECT'),'authenticated não lê hashes');
select ok(not has_function_privilege('anon','public.public_entry_context(text)','EXECUTE'),'anon não executa RPC interna');
select ok(not has_function_privilege('authenticated','public.public_entry_context(text)','EXECUTE'),'authenticated não executa RPC interna');
select ok(has_function_privilege('service_role','public.public_entry_context(text)','EXECUTE'),'service_role executa RPC interna');
select ok((select prosecdef from pg_proc where oid='public.public_entry_context(text)'::regprocedure),'contexto público é SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.issue_business_entry_link(uuid,text,uuid)'::regprocedure),'emissão é SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.revoke_business_entry_link(uuid,uuid)'::regprocedure),'revogação é SECURITY DEFINER');
select ok(not has_function_privilege('anon','public.issue_business_entry_link(uuid,text,uuid)','EXECUTE'),'anon não emite QR');
select ok(not has_function_privilege('authenticated','public.issue_business_entry_link(uuid,text,uuid)','EXECUTE'),'authenticated não chama RPC privilegiada de emissão');
select ok(has_function_privilege('service_role','public.issue_business_entry_link(uuid,text,uuid)','EXECUTE'),'service_role executa RPC de emissão');
select ok(not has_function_privilege('anon','public.revoke_business_entry_link(uuid,uuid)','EXECUTE'),'anon não revoga QR');
select ok(not has_function_privilege('authenticated','public.revoke_business_entry_link(uuid,uuid)','EXECUTE'),'authenticated não chama RPC privilegiada de revogação');
select ok(has_function_privilege('service_role','public.revoke_business_entry_link(uuid,uuid)','EXECUTE'),'service_role executa RPC de revogação');
insert into auth.users(id,email,raw_user_meta_data) values
 ('a9100000-0000-4000-8000-000000000101','entry-owner-a@example.test','{"full_name":"Entry Owner A"}'),
 ('b9200000-0000-4000-8000-000000000101','entry-owner-b@example.test','{"full_name":"Entry Owner B"}');
insert into public.businesses(id,name,slug,created_by) values
 ('a9100000-0000-4000-8000-000000000111','Estúdio Público A','entry-public-a','a9100000-0000-4000-8000-000000000101'),
 ('b9200000-0000-4000-8000-000000000111','Estúdio Privado B','entry-private-b','b9200000-0000-4000-8000-000000000101');
insert into public.business_members(business_id,user_id,role) values
 ('a9100000-0000-4000-8000-000000000111','a9100000-0000-4000-8000-000000000101','owner'),
 ('b9200000-0000-4000-8000-000000000111','b9200000-0000-4000-8000-000000000101','owner');
insert into public.services(business_id,name,duration_minutes,price,is_active) values
 ('a9100000-0000-4000-8000-000000000111','Corte público',45,70,true),
 ('b9200000-0000-4000-8000-000000000111','Serviço tenant B',60,90,true);
insert into public.professionals(business_id,display_name,email,phone,is_active) values
 ('a9100000-0000-4000-8000-000000000111','Profissional A','private-a@example.test','11999990000',true),
 ('b9200000-0000-4000-8000-000000000111','Profissional B','private-b@example.test','11888880000',true);
insert into public.business_entry_links(business_id,token_hash,created_by) values
 ('a9100000-0000-4000-8000-000000000111',repeat('a',64),'a9100000-0000-4000-8000-000000000101'),
 ('b9200000-0000-4000-8000-000000000111',repeat('b',64),'b9200000-0000-4000-8000-000000000101');
select is(public.public_entry_context(repeat('a',64))->'business'->>'name','Estúdio Público A','token A resolve somente seu estabelecimento');
select is(jsonb_array_length(public.public_entry_context(repeat('a',64))->'services'),1,'somente serviços do tenant A');
select is(jsonb_array_length(public.public_entry_context(repeat('a',64))->'professionals'),1,'somente profissionais do tenant A');
select ok(not (public.public_entry_context(repeat('a',64))::text ~* '(phone|email|customer|appointment|calendar_reservation)'),'resposta não inclui PII ou agenda');
update public.business_entry_links set revoked_at=now() where token_hash=repeat('a',64);
select is(public.public_entry_context(repeat('a',64)),null::jsonb,'token revogado não retorna contexto');
select is(public.public_entry_context(repeat('c',64)),null::jsonb,'token inexistente não retorna contexto');
select * from finish();
rollback;
