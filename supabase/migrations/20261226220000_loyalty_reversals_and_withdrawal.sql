-- ZORVIA — estorno compensatório e retirada de adesão no MVP de fidelização
-- Operações privilegiadas, atômicas, auditáveis e restritas a authenticated.

create unique index if not exists loyalty_ledger_one_reversal_per_entry_uidx
  on public.loyalty_ledger (business_id, reverses_entry_id)
  where event_type = 'reversal';

create or replace function public.reverse_loyalty_stamp(
  p_stamp_entry_id uuid,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_stamp public.loyalty_ledger%rowtype;
  v_membership public.loyalty_memberships%rowtype;
  v_program public.loyalty_programs%rowtype;
  v_reward public.loyalty_rewards%rowtype;
  v_existing_reversal public.loyalty_ledger%rowtype;
  v_reversal_id uuid;
  v_net_stamps integer;
  v_net_after integer;
  v_max_earned_cycle integer;
  v_revoked_rewards jsonb := '[]'::jsonb;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if p_reason is null or char_length(trim(p_reason)) not between 3 and 500 then
    raise exception 'loyalty_reversal_reason_required';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 128 then
    raise exception 'valid_idempotency_key_required';
  end if;

  select * into v_stamp
  from public.loyalty_ledger
  where id = p_stamp_entry_id
    and event_type = 'stamp';

  if not found then raise exception 'loyalty_stamp_entry_not_found'; end if;
  if not private.has_business_role(v_stamp.business_id, array['owner','admin','manager']) then
    raise exception 'loyalty_manager_required';
  end if;

  -- Serializa estornos e concessões da mesma adesão.
  select * into v_membership
  from public.loyalty_memberships
  where business_id = v_stamp.business_id
    and id = v_stamp.membership_id
  for update;

  if not found then raise exception 'loyalty_membership_not_found'; end if;

  select * into v_existing_reversal
  from public.loyalty_ledger
  where business_id = v_stamp.business_id
    and idempotency_key = trim(p_idempotency_key);

  if found then
    if v_existing_reversal.event_type <> 'reversal'
       or v_existing_reversal.reverses_entry_id is distinct from v_stamp.id then
      raise exception 'loyalty_idempotency_key_conflict';
    end if;
    return jsonb_build_object(
      'status', 'already_reversed',
      'reversal_id', v_existing_reversal.id,
      'revoked_rewards', '[]'::jsonb
    );
  end if;

  select * into v_stamp
  from public.loyalty_ledger
  where id = p_stamp_entry_id
    and business_id = v_membership.business_id
    and membership_id = v_membership.id
    and event_type = 'stamp'
  for update;

  if not found then raise exception 'loyalty_stamp_entry_not_found'; end if;

  if exists (
    select 1 from public.loyalty_ledger
    where business_id = v_stamp.business_id
      and event_type = 'reversal'
      and reverses_entry_id = v_stamp.id
  ) then
    raise exception 'loyalty_stamp_already_reversed';
  end if;

  select * into v_program
  from public.loyalty_programs
  where business_id = v_membership.business_id
    and id = v_membership.program_id;

  if not found then raise exception 'loyalty_program_not_found'; end if;

  select coalesce(sum(
    case when event_type = 'stamp' then quantity
         when event_type = 'reversal' then -quantity
         else 0 end
  ), 0)::integer
  into v_net_stamps
  from public.loyalty_ledger
  where business_id = v_membership.business_id
    and membership_id = v_membership.id;

  if v_net_stamps <= 0 then raise exception 'loyalty_stamp_balance_invalid'; end if;
  v_net_after := v_net_stamps - 1;
  v_max_earned_cycle := floor(v_net_after::numeric / v_program.stamps_required)::integer;

  -- Uma recompensa já resgatada não pode ser retirada automaticamente.
  perform 1
  from public.loyalty_rewards
  where business_id = v_membership.business_id
    and membership_id = v_membership.id
    and cycle_number > v_max_earned_cycle
  for update;

  if exists (
    select 1
    from public.loyalty_rewards
    where business_id = v_membership.business_id
      and membership_id = v_membership.id
      and cycle_number > v_max_earned_cycle
      and status = 'redeemed'
  ) then
    raise exception 'loyalty_reversal_blocked_reward_already_redeemed';
  end if;

  insert into public.loyalty_ledger (
    business_id, program_id, membership_id, customer_id,
    event_type, quantity, reverses_entry_id, idempotency_key,
    created_by, metadata
  ) values (
    v_stamp.business_id, v_stamp.program_id, v_stamp.membership_id, v_stamp.customer_id,
    'reversal', 1, v_stamp.id, trim(p_idempotency_key),
    v_user_id, jsonb_build_object('reason', trim(p_reason))
  )
  returning id into v_reversal_id;

  -- Revoga apenas recompensas ainda disponíveis em ciclos que perderam a meta.
  for v_reward in
    select *
    from public.loyalty_rewards
    where business_id = v_membership.business_id
      and membership_id = v_membership.id
      and cycle_number > v_max_earned_cycle
      and status = 'available'
    order by cycle_number desc
    for update
  loop
    update public.loyalty_rewards
    set status = 'revoked'
    where business_id = v_reward.business_id
      and id = v_reward.id;

    insert into public.loyalty_ledger (
      business_id, program_id, membership_id, customer_id,
      event_type, quantity, reward_id, idempotency_key, created_by, metadata
    ) values (
      v_reward.business_id, v_reward.program_id, v_reward.membership_id, v_stamp.customer_id,
      'reward_revoked', 1, v_reward.id,
      'reward-revoked:' || v_reward.id::text || ':' || v_reversal_id::text,
      v_user_id,
      jsonb_build_object('reason', 'stamp_reversal', 'reverses_entry_id', v_stamp.id)
    );

    v_revoked_rewards := v_revoked_rewards || jsonb_build_array(v_reward.id);
  end loop;

  return jsonb_build_object(
    'status', 'reversed',
    'reversal_id', v_reversal_id,
    'net_stamps', v_net_after,
    'revoked_rewards', v_revoked_rewards
  );
end;
$$;

create or replace function public.withdraw_loyalty_membership(
  p_membership_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_membership public.loyalty_memberships%rowtype;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;

  select * into v_membership
  from public.loyalty_memberships
  where id = p_membership_id
  for update;

  if not found then raise exception 'loyalty_membership_not_found'; end if;
  if not private.has_business_role(v_membership.business_id, array['owner','admin','manager']) then
    raise exception 'loyalty_manager_required';
  end if;

  if v_membership.status = 'withdrawn' then
    return jsonb_build_object(
      'status', 'already_withdrawn',
      'membership_id', v_membership.id,
      'withdrawn_at', v_membership.withdrawn_at
    );
  end if;

  update public.loyalty_memberships
  set status = 'withdrawn',
      withdrawn_at = now()
  where business_id = v_membership.business_id
    and id = v_membership.id;

  insert into public.audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    v_membership.business_id, v_user_id, 'loyalty.membership.withdrawn',
    'loyalty_membership', v_membership.id,
    jsonb_build_object(
      'reason', nullif(trim(p_reason), ''),
      'program_id', v_membership.program_id,
      'customer_id', v_membership.customer_id,
      'preserved_existing_rewards', true
    )
  );

  return jsonb_build_object(
    'status', 'withdrawn',
    'membership_id', v_membership.id
  );
end;
$$;

-- Corrige o processamento de visitas para suportar reaquisição de um ciclo
-- anteriormente revogado e preservar atendimentos ocorridos antes da retirada.
create or replace function public.record_loyalty_visit(p_visit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit public.customer_visits%rowtype;
  v_program record;
  v_membership public.loyalty_memberships%rowtype;
  v_existing_reward public.loyalty_rewards%rowtype;
  v_user_id uuid := (select auth.uid());
  v_stamp_id uuid;
  v_reward_id uuid;
  v_rows integer;
  v_net_stamps integer;
  v_cycle integer;
  v_issued jsonb := '[]'::jsonb;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;

  select * into v_visit
  from public.customer_visits
  where id = p_visit_id;

  if not found then raise exception 'customer_visit_not_found'; end if;
  if not private.has_business_role(v_visit.business_id, array['owner','admin','manager','professional','attendant']) then
    raise exception 'loyalty_staff_required';
  end if;

  for v_program in
    select p.*
    from public.loyalty_programs p
    where p.business_id = v_visit.business_id
      and p.status = 'active'
      and p.activated_at <= v_visit.occurred_at
    order by p.id
    for update
  loop
    v_stamp_id := null;
    v_reward_id := null;

    select * into v_membership
    from public.loyalty_memberships m
    where m.business_id = v_program.business_id
      and m.program_id = v_program.id
      and m.customer_id = v_visit.customer_id
      and m.joined_at <= v_visit.occurred_at
      and (m.withdrawn_at is null or m.withdrawn_at > v_visit.occurred_at)
    for update;

    if not found then continue; end if;

    insert into public.loyalty_ledger (
      business_id, program_id, membership_id, customer_id,
      event_type, quantity, source_visit_id, idempotency_key,
      created_by, metadata
    ) values (
      v_visit.business_id, v_program.id, v_membership.id, v_visit.customer_id,
      'stamp', 1, v_visit.id,
      'stamp:' || v_program.id::text || ':' || v_visit.id::text,
      v_user_id, jsonb_build_object('service_name', v_visit.service_name)
    )
    on conflict (business_id, program_id, source_visit_id)
      where event_type = 'stamp'
      do nothing
    returning id into v_stamp_id;

    get diagnostics v_rows = row_count;
    if v_rows = 0 then continue; end if;

    select coalesce(sum(
      case when event_type = 'stamp' then quantity
           when event_type = 'reversal' then -quantity
           else 0 end
    ), 0)::integer
    into v_net_stamps
    from public.loyalty_ledger
    where business_id = v_visit.business_id
      and membership_id = v_membership.id;

    if v_net_stamps > 0 and mod(v_net_stamps, v_program.stamps_required) = 0 then
      v_cycle := v_net_stamps / v_program.stamps_required;

      select * into v_existing_reward
      from public.loyalty_rewards
      where business_id = v_program.business_id
        and membership_id = v_membership.id
        and cycle_number = v_cycle
      for update;

      if found and v_existing_reward.status = 'revoked' then
        update public.loyalty_rewards
        set status = 'available',
            issued_at = now(),
            expires_at = case when v_program.validity_days is null then null
                              else now() + make_interval(days => v_program.validity_days) end
        where business_id = v_existing_reward.business_id
          and id = v_existing_reward.id
        returning id into v_reward_id;
      elsif not found then
        insert into public.loyalty_rewards (
          business_id, program_id, membership_id, cycle_number,
          title_snapshot, description_snapshot, expires_at
        ) values (
          v_program.business_id, v_program.id, v_membership.id, v_cycle,
          v_program.reward_title, v_program.reward_description,
          case when v_program.validity_days is null then null
               else now() + make_interval(days => v_program.validity_days) end
        )
        on conflict (business_id, membership_id, cycle_number) do nothing
        returning id into v_reward_id;
      end if;

      if v_reward_id is not null then
        insert into public.loyalty_ledger (
          business_id, program_id, membership_id, customer_id,
          event_type, quantity, reward_id, idempotency_key, created_by
        ) values (
          v_program.business_id, v_program.id, v_membership.id, v_visit.customer_id,
          'reward_issued', 1, v_reward_id,
          'reward-issued:' || v_membership.id::text || ':' || v_cycle::text || ':' || v_stamp_id::text,
          v_user_id
        );
        v_issued := v_issued || jsonb_build_array(v_reward_id);
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'status', case when v_stamp_id is null and jsonb_array_length(v_issued) = 0 then 'no_new_stamp' else 'recorded' end,
    'rewards_issued', v_issued
  );
end;
$$;

revoke all on function public.reverse_loyalty_stamp(uuid,text,text) from public, anon;
revoke all on function public.withdraw_loyalty_membership(uuid,text) from public, anon;
revoke all on function public.record_loyalty_visit(uuid) from public, anon;

grant execute on function public.reverse_loyalty_stamp(uuid,text,text) to authenticated;
grant execute on function public.withdraw_loyalty_membership(uuid,text) to authenticated;
grant execute on function public.record_loyalty_visit(uuid) to authenticated;

comment on function public.reverse_loyalty_stamp(uuid,text,text) is
  'Estorna um carimbo com evento compensatório; bloqueia se uma recompensa afetada já foi resgatada.';
comment on function public.withdraw_loyalty_membership(uuid,text) is
  'Retira a adesão sem apagar histórico nem invalidar recompensas já emitidas.';
