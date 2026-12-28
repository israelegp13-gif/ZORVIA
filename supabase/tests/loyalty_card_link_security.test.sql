begin;

select plan(10);

select ok(
  to_regprocedure('public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid)') is not null,
  'RPC de emissão atômica existe'
);
select ok(
  to_regprocedure('public.revoke_loyalty_card_links(uuid,uuid,uuid)') is not null,
  'RPC de revogação existe'
);

select ok(
  (select prosecdef from pg_proc where oid = 'public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid)'::regprocedure),
  'RPC de emissão usa SECURITY DEFINER'
);
select ok(
  (select prosecdef from pg_proc where oid = 'public.revoke_loyalty_card_links(uuid,uuid,uuid)'::regprocedure),
  'RPC de revogação usa SECURITY DEFINER'
);

select ok(
  not has_function_privilege('anon', 'public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid)', 'EXECUTE'),
  'anon não pode emitir links'
);
select ok(
  not has_function_privilege('authenticated', 'public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid)', 'EXECUTE'),
  'authenticated não pode chamar RPC privilegiada de emissão diretamente'
);
select ok(
  has_function_privilege('service_role', 'public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid)', 'EXECUTE'),
  'service_role pode executar emissão via Edge Function'
);

select ok(
  not has_function_privilege('anon', 'public.revoke_loyalty_card_links(uuid,uuid,uuid)', 'EXECUTE'),
  'anon não pode revogar links'
);
select ok(
  not has_function_privilege('authenticated', 'public.revoke_loyalty_card_links(uuid,uuid,uuid)', 'EXECUTE'),
  'authenticated não pode chamar RPC privilegiada de revogação diretamente'
);
select ok(
  has_function_privilege('service_role', 'public.revoke_loyalty_card_links(uuid,uuid,uuid)', 'EXECUTE'),
  'service_role pode executar revogação via Edge Function'
);

select * from finish();
rollback;
