-- ZORVIA — estorno auditável de atendimento e reversão de carimbos
-- Mantém o atendimento no histórico e executa a compensação de fidelidade na mesma transação.

alter table public.customer_visits
  add column if not exists reversed_at timestamptz,
  add column if not exists reversed_by uuid references auth.users(id) on delete restrict,
  add column if not exists reversal_reason text
    check (reversal_reason is null or char_length(reversal_reason) between 3 and 500);

alter table public.customer_visits
  add constraint customer_visits_reversal_state_check
  check (
    (reversed_at is null and reversed_by is null and reversal_reason is null)
    or
    (reversed_at is not null and reversed_by is not null and reversal_reason is not null)
  );

comment on column public.customer_visits.reversed_at is
  'Quando o atendimento foi estornado; o registro original é preservado.';
comment on column public.customer_visits.reversal_reason is
  'Motivo obrigatório do estorno, preservado para auditoria.';

create or replace function public.reverse_customer_visit(
  p_visit_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_visit public.customer_visits%rowtype;
  v_stamp record;
  v_reversal jsonb;
  v_reversals jsonb := '[]'::jsonb;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if p_reason is null or char_length(trim(p_reason)) not between 3 and 500 then
    raise exception 'customer_visit_reversal_reason_required';
  end if;

  select * into v_visit
  from public.customer_visits
  where id = p_visit_id
  for update;

  if not found then raise exception 'customer_visit_not_found'; end if;
  if not private.has_business_role(v_visit.business_id, array['owner','admin','manager']) then
    raise exception 'customer_visit_reversal_manager_required';
  end if;

  if v_visit.reversed_at is not null then
    return jsonb_build_object(
      'status', 'already_reversed',
      'visit_id', v_visit.id,
      'reversed_at', v_visit.reversed_at
    );
  end if;

  -- Cada carimbo é compensado pelo RPC já protegido e idempotente.
  -- Se qualquer reversão for bloqueada (ex.: benefício resgatado), toda a
  -- transação, inclusive as reversões anteriores deste atendimento, sofre rollback.
  for v_stamp in
    select id
    from public.loyalty_ledger
    where business_id = v_visit.business_id
      and source_visit_id = v_visit.id
      and event_type = 'stamp'
    order by created_at, id
  loop
    v_reversal := public.reverse_loyalty_stamp(
      v_stamp.id,
      trim(p_reason),
      'visit-reversal:' || v_visit.id::text || ':' || v_stamp.id::text
    );
    v_reversals := v_reversals || jsonb_build_array(v_reversal);
  end loop;

  update public.customer_visits
  set reversed_at = now(),
      reversed_by = v_user_id,
      reversal_reason = trim(p_reason)
  where business_id = v_visit.business_id
    and id = v_visit.id;

  insert into public.audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    v_visit.business_id, v_user_id, 'customer_visit.reversed',
    'customer_visit', v_visit.id,
    jsonb_build_object(
      'customer_id', v_visit.customer_id,
      'service_name', v_visit.service_name,
      'amount', v_visit.amount,
      'reason', trim(p_reason),
      'loyalty_reversals', v_reversals
    )
  );

  return jsonb_build_object(
    'status', 'reversed',
    'visit_id', v_visit.id,
    'reversed_at', now(),
    'loyalty_reversals', v_reversals
  );
end;
$$;

revoke all on function public.reverse_customer_visit(uuid,text) from public, anon;
grant execute on function public.reverse_customer_visit(uuid,text) to authenticated;

comment on function public.reverse_customer_visit(uuid,text) is
  'Estorna um atendimento sem apagá-lo, reverte carimbos elegíveis e audita a operação atomicamente.';
