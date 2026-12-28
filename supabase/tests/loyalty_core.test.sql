begin;

select plan(56);

-- Estrutura, isolamento e grants: todos os testes são executados no Postgres local.
select has_table('public', 'loyalty_programs', 'programas existem');
select has_table('public', 'loyalty_memberships', 'adesões existem');
select has_table('public', 'loyalty_rewards', 'recompensas existem');
select has_table('public', 'loyalty_ledger', 'ledger existe');
select has_table('public', 'loyalty_redemptions', 'resgates existem');

select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_programs'::regclass), 'RLS ativo em programas');
select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_memberships'::regclass), 'RLS ativo em adesões');
select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_rewards'::regclass), 'RLS ativo em recompensas');
select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_ledger'::regclass), 'RLS ativo no ledger');
select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_redemptions'::regclass), 'RLS ativo em resgates');

select ok(not has_table_privilege('authenticated', 'public.loyalty_ledger', 'INSERT'), 'authenticated não insere diretamente no ledger');
select ok(not has_table_privilege('authenticated', 'public.loyalty_ledger', 'UPDATE'), 'authenticated não altera diretamente o ledger');
select ok(not has_table_privilege('anon', 'public.loyalty_ledger', 'SELECT'), 'anon não lê o ledger');
select ok(not has_function_privilege('anon', 'public.reverse_loyalty_stamp(uuid,text,text)', 'EXECUTE'), 'anon não executa estorno');
select ok(has_function_privilege('authenticated', 'public.reverse_loyalty_stamp(uuid,text,text)', 'EXECUTE'), 'authenticated pode chamar RPC de estorno');
select ok((select prosecdef from pg_proc where oid = 'public.reverse_loyalty_stamp(uuid,text,text)'::regprocedure), 'RPC de estorno usa SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid = 'public.withdraw_loyalty_membership(uuid,text)'::regprocedure), 'RPC de retirada usa SECURITY DEFINER');

-- Fixtures descartáveis: dois tenants, dois proprietários e uma atendente.
insert into auth.users (id, email, raw_user_meta_data)
values
  ('10000000-0000-4000-8000-000000000001', 'loyalty-owner-a@example.test', '{"full_name":"Owner A"}'),
  ('10000000-0000-4000-8000-000000000002', 'loyalty-attendant-a@example.test', '{"full_name":"Attendant A"}'),
  ('20000000-0000-4000-8000-000000000001', 'loyalty-owner-b@example.test', '{"full_name":"Owner B"}');

insert into public.businesses (id, name, slug, created_by)
values
  ('a0000000-0000-4000-8000-000000000001', 'Tenant A Test', 'tenant-a-loyalty-test', '10000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000001', 'Tenant B Test', 'tenant-b-loyalty-test', '20000000-0000-4000-8000-000000000001');

insert into public.business_members (business_id, user_id, role)
values
  ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner'),
  ('a0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'attendant'),
  ('b0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'owner');

insert into public.customers (id, business_id, full_name)
values
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Customer A'),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Customer B');

insert into public.customer_visits (id, business_id, customer_id, service_name, occurred_at, created_by)
values
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Unhas 1', now() - interval '5 minutes', '10000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Unhas 2', now() - interval '5 minutes', '10000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Unhas 3', now() - interval '5 minutes', '10000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Unhas 4 futura', now() + interval '1 hour', '10000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Unhas 5 passada', now() - interval '5 minutes', '10000000-0000-4000-8000-000000000001'),
  ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Serviço B', now() - interval '1 day', '20000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$select public.create_loyalty_program(
    'a0000000-0000-4000-8000-000000000001',
    'Programa Teste', null, 2::smallint, 'Esmaltação grátis', 'Benefício de teste', 30
  )$$,
  'owner cria programa'
);

select lives_ok(
  $$select public.set_loyalty_program_status(
    (select id from public.loyalty_programs where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'active'
  )$$,
  'owner ativa programa'
);

select throws_ok(
  $$select public.join_loyalty_program(
    (select id from public.loyalty_programs where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'a1000000-0000-4000-8000-000000000001',
    false,
    'digital'
  )$$,
  'P0001',
  'customer_consent_required',
  'adesão sem ciência é recusada'
);

select lives_ok(
  $$select public.join_loyalty_program(
    (select id from public.loyalty_programs where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'a1000000-0000-4000-8000-000000000001',
    true,
    'digital'
  )$$,
  'adesão com ciência explícita é criada'
);

-- Ajusta somente os timestamps dos fixtures para cobrir as janelas temporais:
-- programa ativo antes da adesão; visitas elegíveis depois da adesão e antes da retirada.
reset role;
update public.loyalty_programs
set activated_at = now() - interval '20 minutes'
where business_id = 'a0000000-0000-4000-8000-000000000001';
update public.loyalty_memberships
set joined_at = now() - interval '10 minutes'
where business_id = 'a0000000-0000-4000-8000-000000000001';
update public.customer_visits
set occurred_at = now() - interval '5 minutes'
where id in (
  'a2000000-0000-4000-8000-000000000001',
  'a2000000-0000-4000-8000-000000000002',
  'a2000000-0000-4000-8000-000000000003',
  'a2000000-0000-4000-8000-000000000005'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000001')$$,
  'primeira visita gera carimbo'
);
select lives_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000001')$$,
  'retry da mesma visita é aceito sem duplicar'
);
select is(
  (select count(*)::integer from public.loyalty_ledger where event_type = 'stamp' and source_visit_id = 'a2000000-0000-4000-8000-000000000001'),
  1,
  'uma visita gera exatamente um carimbo'
);

select lives_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000002')$$,
  'segunda visita gera carimbo e recompensa'
);
select is(
  (select count(*)::integer from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001'),
  1,
  'meta gera uma única recompensa'
);
select is(
  (select status from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001' limit 1),
  'available',
  'recompensa começa disponível'
);

select lives_ok(
  $$select public.reverse_loyalty_stamp(
    (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000001' and event_type = 'stamp'),
    'Atendimento lançado por engano',
    'test-reversal-key-0001'
  )$$,
  'estorno autorizado cria evento compensatório'
);
select is(
  (select count(*)::integer from public.loyalty_ledger where event_type = 'reversal' and reverses_entry_id = (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000001' and event_type = 'stamp')),
  1,
  'estorno referencia o lançamento original sem apagá-lo'
);
select is(
  (select status from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001' limit 1),
  'revoked',
  'recompensa não resgatada é revogada quando perde a meta'
);
select is(
  public.reverse_loyalty_stamp(
    (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000001' and event_type = 'stamp'),
    'Atendimento lançado por engano',
    'test-reversal-key-0001'
  )->>'status',
  'already_reversed',
  'retry idempotente do estorno não duplica evento'
);

select lives_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000003')$$,
  'novo atendimento recupera ciclo revogado'
);
select is(
  (select status from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001' limit 1),
  'available',
  'recompensa volta a disponível após completar novamente o ciclo'
);
select is(
  (select count(*)::integer from public.loyalty_ledger where event_type = 'reward_issued'),
  2,
  'reativação registra nova emissão no ledger'
);

select lives_ok(
  $$select public.redeem_loyalty_reward(
    (select id from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'Resgate de teste'
  )$$,
  'recompensa disponível pode ser resgatada'
);
select is(
  (select status from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001'),
  'redeemed',
  'resgate altera o estado da recompensa'
);
select throws_ok(
  $$select public.reverse_loyalty_stamp(
    (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000002' and event_type = 'stamp'),
    'Tentativa de estornar recompensa já resgatada',
    'test-reversal-blocked-redeemed'
  )$$,
  'P0001',
  'loyalty_reversal_blocked_reward_already_redeemed',
  'estorno que afetaria recompensa resgatada é bloqueado'
);
select is(
  (select count(*)::integer from public.loyalty_ledger
   where event_type = 'reversal'
     and reverses_entry_id = (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000002' and event_type = 'stamp')),
  0,
  'estorno bloqueado não deixa lançamento parcial'
);
select is(
  (select count(*)::integer from public.loyalty_redemptions
   where reward_id = (select id from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001')),
  1,
  'resgate possui registro único'
);

select lives_ok(
  $$select public.withdraw_loyalty_membership(
    (select id from public.loyalty_memberships where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'Solicitação da cliente'
  )$$,
  'owner retira adesão'
);
select is(
  (select status from public.loyalty_memberships where business_id = 'a0000000-0000-4000-8000-000000000001'),
  'withdrawn',
  'adesão fica marcada como retirada'
);
select is(
  (select status from public.loyalty_rewards where business_id = 'a0000000-0000-4000-8000-000000000001' limit 1),
  'redeemed',
  'retirada preserva recompensa já resgatada'
);
select is(
  public.withdraw_loyalty_membership(
    (select id from public.loyalty_memberships where business_id = 'a0000000-0000-4000-8000-000000000001'),
    'Solicitação da cliente'
  )->>'status',
  'already_withdrawn',
  'retirada repetida é idempotente'
);

select is(
  public.record_loyalty_visit('a2000000-0000-4000-8000-000000000004')->>'status',
  'no_new_stamp',
  'atendimento após retirada não concede carimbo'
);
select lives_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000005')$$,
  'atendimento ocorrido antes da retirada pode ser processado depois'
);
select is(
  (select count(*)::integer from public.loyalty_ledger where event_type = 'stamp' and source_visit_id = 'a2000000-0000-4000-8000-000000000005'),
  1,
  'visita anterior à retirada preserva elegibilidade temporal'
);

select lives_ok(
  $q$select public.reverse_customer_visit('a2000000-0000-4000-8000-000000000005', 'Atendimento lançado em duplicidade')$q$,
  'estorno de atendimento executa a reversão transacional'
);
select is(
  (select reversed_at is not null from public.customer_visits where id = 'a2000000-0000-4000-8000-000000000005'),
  true,
  'atendimento permanece no histórico com status estornado'
);
select is(
  (select count(*)::integer from public.loyalty_ledger
   where event_type = 'reversal'
     and reverses_entry_id = (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000005' and event_type = 'stamp')),
  1,
  'estorno de atendimento reverte o carimbo associado'
);
select is(
  public.reverse_customer_visit('a2000000-0000-4000-8000-000000000005', 'Atendimento lançado em duplicidade')->>'status',
  'already_reversed',
  'repetição do estorno de atendimento é idempotente'
);
select is(
  (select count(*)::integer from public.audit_events where action = 'customer_visit.reversed' and entity_id = 'a2000000-0000-4000-8000-000000000005'),
  1,
  'estorno de atendimento gera uma única trilha de auditoria'
);

-- Troca de identidade: usuário do tenant B não enxerga nem opera dados do tenant A.
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(
  (select count(*)::integer from public.loyalty_programs where business_id = 'a0000000-0000-4000-8000-000000000001'),
  0,
  'RLS impede leitura de programa de outro tenant'
);
select throws_ok(
  $$select public.record_loyalty_visit('a2000000-0000-4000-8000-000000000001')$$,
  'P0001',
  'loyalty_staff_required',
  'RPC bloqueia operação em atendimento de outro tenant'
);

-- Atendente pode operar visitas, mas não executar estorno gerencial.
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $q$select public.reverse_loyalty_stamp(
    (select id from public.loyalty_ledger where source_visit_id = 'a2000000-0000-4000-8000-000000000002' and event_type = 'stamp'),
    'Tentativa sem papel gerencial',
    'test-reversal-key-unauthorized'
  )$q$,
  'P0001',
  'loyalty_manager_required',
  'atendente não pode estornar carimbo'
);

select throws_ok(
  $q$select public.reverse_customer_visit('a2000000-0000-4000-8000-000000000004', 'Tentativa sem papel gerencial')$q$,
  'P0001',
  'customer_visit_reversal_manager_required',
  'atendente não pode estornar atendimento'
);

reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(
  (select count(*)::integer from public.audit_events where action = 'loyalty.membership.withdrawn' and entity_type = 'loyalty_membership'),
  1,
  'retirada gera trilha de auditoria'
);

select * from finish();
rollback;
