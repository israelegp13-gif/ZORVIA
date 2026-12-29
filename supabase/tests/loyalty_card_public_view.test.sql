begin;
select plan(5);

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

-- Não testar ausência de SELECT do service_role nas tabelas-base aqui:
-- o Supabase local aplica grants padrão diferentes dos privilégios observados
-- no projeto remoto. A segurança desta rota é garantida pela RPC SECURITY
-- DEFINER e pelo EXECUTE restrito acima; esta migration não concede grants
-- de tabela a service_role.

select * from finish();
rollback;
