-- ZORVIA — operações transacionais iniciais do MVP de fidelização
-- Todas as funções validam o usuário no banco, usam search_path vazio
-- e só podem ser executadas por usuários autenticados.

create or replace function public.create_loyalty_program(
  p_business_id uuid,
  p_name text,
  p_description text,
  p_stamps_required smallint,
  p_reward_title text,
  p_reward_description text,
  p_validity_days integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_program_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not private.has_business_role(p_business_id, array['owner','admin','manager']) then
    raise exception 'loyalty_manager_required';
  end if;

  insert into public.loyalty_programs (
    business_id, name, description, stamps_required, reward_title,
    reward_description, validity_days, created_by
  ) values (
    p_business_id, trim(p_name), nullif(trim(p_description), ''),
    p_stamps_required, trim(p_reward_title),
    nullif(trim(p_reward_description), ''), p_validity_days, v_user_id
  ) returning id into v_program_id;

  return v_program_id;
end;
$$;

create or replace function public.set_loyalty_program_status(
  p_program_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_program public.loyalty_programs%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if p_status not in ('active','paused','ended') then
    raise exception 'invalid_loyalty_program_status';
  end if;

  select * into v_program
  from public.loyalty_programs
  where id = p_program_id
  for update;

  if not found then raise exception 'loyalty_program_not_found'; end if;
  if not private.has_business_role(v_program.business_id, array['owner','admin','manager']) then
    raise exception 'loyalty_manager_required';
  end if;
  if v_program.status = 'ended' then raise exception 'loyalty_program_already_ended'; end if;
  if p_status = 'paused' and v_program.status <> 'active' then
    raise exception 'only_active_program_can_be_paused';
  end if;
  if p_status = 'active' and v_program.status not in ('draft','paused') then
    raise exception 'program_cannot_be_activated_from_current_state';
  end if;

  update public.loyalty_programs
  set status = p_status,
      activated_at = case when p_status = 'active' then coalesce(activated_at, now()) else activated_at end
  where id = p_program_id;

  return p_status;
end;
$$;

create or replace function public.join_loyalty_program(
  p_program_id uuid,
  p_customer_id uuid,
  p_customer_consent boolean,
  p_consent_method text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_program public.loyalty_programs%rowtype;
  v_user_id uuid := (select auth.uid());
  v_membership_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if p_customer_consent is distinct from true then
    raise exception 'customer_consent_required';
  end if;
  if p_consent_method not in ('in_person','digital','verbal') then
    raise exception 'invalid_consent_method';
  end if;

  select * into v_program
  from public.loyalty_programs
  where id = p_program_id
  for update;

  if not found then raise exception 'loyalty_program_not_found'; end if;
  if v_program.status <> 'active' then raise exception 'loyalty_program_not_active'; end if;
  if not private.has_business_role(v_program.business_id, array['owner','admin','manager','professional','attendant']) then
    raise exception 'loyalty_staff_required';
  end if;

  insert into public.loyalty_memberships (
    business_id, program_id, customer_id, consented_at, consent_method
  ) values (
    v_program.business_id, v_program.id, p_customer_id, now(), p_consent_method
  )
  on conflict (business_id, program_id, customer_id) do nothing
  returning id into v_membership_id;

  if v_membership_id is null then
    select id into v_membership_id
    from public.loyalty_memberships
    where business_id = v_program.business_id
      and program_id = v_program.id
      and customer_id = p_customer_id
      and status = 'active';
    if v_membership_id is null then
      raise exception 'customer_membership_previously_withdrawn';
    end if;
  end if;

  return v_membership_id;
end;
$$;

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
    select * into v_membership
    from public.loyalty_memberships m
    where m.business_id = v_program.business_id
      and m.program_id = v_program.id
      and m.customer_id = v_visit.customer_id
      and m.status = 'active'
      and m.joined_at <= v_visit.occurred_at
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

      if v_reward_id is not null then
        insert into public.loyalty_ledger (
          business_id, program_id, membership_id, customer_id,
          event_type, quantity, reward_id, idempotency_key, created_by
        ) values (
          v_program.business_id, v_program.id, v_membership.id, v_visit.customer_id,
          'reward_issued', 1, v_reward_id,
          'reward-issued:' || v_membership.id::text || ':' || v_cycle::text,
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

create or replace function public.redeem_loyalty_reward(
  p_reward_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reward public.loyalty_rewards%rowtype;
  v_user_id uuid := (select auth.uid());
  v_redemption_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;

  select * into v_reward
  from public.loyalty_rewards
  where id = p_reward_id
  for update;

  if not found then raise exception 'loyalty_reward_not_found'; end if;
  if not private.has_business_role(v_reward.business_id, array['owner','admin','manager','professional','attendant']) then
    raise exception 'loyalty_staff_required';
  end if;

  if v_reward.status <> 'available' then
    raise exception 'loyalty_reward_not_available';
  end if;

  if v_reward.expires_at is not null and v_reward.expires_at <= now() then
    update public.loyalty_rewards set status = 'expired' where id = v_reward.id;
    insert into public.loyalty_ledger (
      business_id, program_id, membership_id,
      customer_id, event_type, quantity, reward_id,
      idempotency_key, created_by
    )
    select v_reward.business_id, v_reward.program_id, v_reward.membership_id,
      m.customer_id, 'reward_expired', 1, v_reward.id,
      'reward-expired:' || v_reward.id::text, v_user_id
    from public.loyalty_memberships m
    where m.id = v_reward.membership_id;
    return jsonb_build_object('status','expired');
  end if;

  insert into public.loyalty_redemptions (
    business_id, reward_id, redeemed_by, notes
  ) values (
    v_reward.business_id, v_reward.id, v_user_id, nullif(trim(p_notes), '')
  ) returning id into v_redemption_id;

  update public.loyalty_rewards set status = 'redeemed' where id = v_reward.id;

  insert into public.loyalty_ledger (
    business_id, program_id, membership_id, customer_id,
    event_type, quantity, reward_id,
    idempotency_key, created_by
  )
  select v_reward.business_id, v_reward.program_id, v_reward.membership_id,
    m.customer_id, 'reward_redeemed', 1, v_reward.id,
    'reward-redeemed:' || v_reward.id::text, v_user_id
  from public.loyalty_memberships m
  where m.id = v_reward.membership_id;

  return jsonb_build_object('status','redeemed','redemption_id',v_redemption_id);
end;
$$;

-- As funções são endpoints de escrita privilegiados: negar PUBLIC/anon
-- e conceder somente a authenticated. O corpo de cada função valida papel,
-- tenant, identidade e estado da operação; search_path permanece vazio.
revoke all on function public.create_loyalty_program(uuid,text,text,smallint,text,text,integer) from public, anon;
revoke all on function public.set_loyalty_program_status(uuid,text) from public, anon;
revoke all on function public.join_loyalty_program(uuid,uuid,boolean,text) from public, anon;
revoke all on function public.record_loyalty_visit(uuid) from public, anon;
revoke all on function public.redeem_loyalty_reward(uuid,text) from public, anon;

grant execute on function public.create_loyalty_program(uuid,text,text,smallint,text,text,integer) to authenticated;
grant execute on function public.set_loyalty_program_status(uuid,text) to authenticated;
grant execute on function public.join_loyalty_program(uuid,uuid,boolean,text) to authenticated;
grant execute on function public.record_loyalty_visit(uuid) to authenticated;
grant execute on function public.redeem_loyalty_reward(uuid,text) to authenticated;

comment on function public.record_loyalty_visit(uuid) is
  'Concede no máximo um carimbo por visita elegível e emite recompensas na mesma transação.';
comment on function public.redeem_loyalty_reward(uuid,text) is
  'Resgata uma recompensa disponível sob bloqueio de linha; uma recompensa só pode ser consumida uma vez.';
