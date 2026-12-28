begin;
select plan(9);

select ok(
  to_regprocedure('public.view_loyalty_card_public(text)') is not null,
  'RPC de visualização pública existe'
);
select ok(
  (select prosecdef from pg_proc where oid = 'public.view_loyalty_card_public(text)'::regprocedure),
  'RPC de visualização usa SECURITY DEFINER'
);
select ok(
  not has_function_privilege('anon', 'public.view_loyalty_card_public(text)', 'EXECUTE'),
  'anon não pode chamar a RPC diretamente'
);
select ok(
  not has_function_privilege('authenticated', 'public.view_loyalty_card_public(text)', 'EXECUTE'),
  'authenticated não pode chamar a RPC diretamente'
);
select ok(
  has_function_privilege('service_role', 'public.view_loyalty_card_public(text)', 'EXECUTE'),
  'service_role pode chamar a RPC pela Edge Function'
);
select ok(
  not has_table_privilege('service_role', 'public.loyalty_card_links', 'SELECT'),
  'service_role continua sem SELECT em loyalty_card_links'
);
select ok(
  not has_table_privilege('service_role', 'public.loyalty_memberships', 'SELECT'),
  'service_role continua sem SELECT em loyalty_memberships'
);
select ok(
  not has_table_privilege('service_role', 'public.loyalty_ledger', 'SELECT'),
  'service_role continua sem SELECT em loyalty_ledger'
);
select ok(
  not has_table_privilege('service_role', 'public.loyalty_rewards', 'SELECT'),
  'service_role continua sem SELECT em loyalty_rewards'
);

select * from finish();
rollback;
