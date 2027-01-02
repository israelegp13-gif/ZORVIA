begin;
select plan(5);
select has_function('public','business_program_entitlements',array['uuid'],'program entitlement snapshot exists');
select ok(has_function_privilege('authenticated','public.business_program_entitlements(uuid)','EXECUTE'),'authenticated members can read their program entitlements');
select ok(not has_function_privilege('anon','public.business_program_entitlements(uuid)','EXECUTE'),'anonymous users cannot inspect tenant entitlements');
select ok(not has_function_privilege('public','public.business_program_entitlements(uuid)','EXECUTE'),'public role cannot inspect tenant entitlements');
select ok(position('private.business_has_feature' in pg_get_functiondef('public.business_program_entitlements(uuid)'::regprocedure)) > 0,'the snapshot delegates to the canonical entitlement predicate');
select * from finish();
rollback;
