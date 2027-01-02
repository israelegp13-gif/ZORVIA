begin;
select plan(5);
select has_function('public','public_entry_context',array['text'],'the public showcase context remains a curated RPC');
select ok(has_function_privilege('service_role','public.public_entry_context(text)','EXECUTE'),'only the trusted service role can call the public context RPC');
select ok(not has_function_privilege('anon','public.public_entry_context(text)','EXECUTE'),'anonymous clients cannot bypass the public entry Edge Function');
select ok(position('digitalProgram' in pg_get_functiondef('public.public_entry_context(text)'::regprocedure)) > 0,'active Laço Digital campaign summary is included in the curated context');
select ok(position('whatsapp' in pg_get_functiondef('public.public_entry_context(text)'::regprocedure)) > 0,'public showcase context includes the establishment WhatsApp contact');\nselect * from finish();
rollback;
