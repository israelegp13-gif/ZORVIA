-- ZORVIA A6 — conclusão de atendimento e concessão idempotente de fidelidade.
-- A visita de histórico é vinculada de forma única ao appointment de origem.
create unique index if not exists appointments_business_id_id_uq
  on public.appointments (business_id, id);

alter table public.customer_visits
  add column source_appointment_id uuid;

alter table public.customer_visits
  add constraint customer_visits_source_appointment_fk
  foreign key (business_id, source_appointment_id)
  references public.appointments (business_id, id)
  on delete restrict;

create unique index customer_visits_one_per_appointment_uidx
  on public.customer_visits (business_id, source_appointment_id)
  where source_appointment_id is not null;

comment on column public.customer_visits.source_appointment_id is
  'Appointment que originou a visita concluída; único por estabelecimento para idempotência.';

create or replace function private.enforce_appointment_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = old.status then return new; end if;
  if not (
    (old.status = 'confirmed' and new.status in ('checked_in','completed','cancelled','no_show'))
    or (old.status = 'checked_in' and new.status in ('completed','cancelled'))
  ) then
    raise exception 'appointment_status_transition_not_allowed: % -> %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function private.release_cancelled_appointment_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('cancelled','completed','no_show')
     and old.status not in ('cancelled','completed','no_show') then
    update public.calendar_reservations
    set status = 'released'
    where appointment_id = new.id
      and business_id = new.business_id
      and status = 'active';
  end if;
  return new;
end;
$$;

create or replace function public.staff_complete_appointment(
  p_business_id uuid,
  p_appointment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_visit_id uuid;
  v_loyalty_result jsonb;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;

  select a.* into v_appointment
  from public.appointments a
  where a.id = p_appointment_id and a.business_id = p_business_id
  for update;

  if not found then
    raise exception 'agenda_appointment_unavailable' using errcode = 'P0002';
  end if;
  if v_appointment.status not in ('confirmed','checked_in','completed') then
    raise exception 'agenda_appointment_unavailable' using errcode = 'P0002';
  end if;

  if v_appointment.status <> 'completed' then
    update public.appointments
    set status = 'completed'
    where id = v_appointment.id and business_id = p_business_id;
  end if;

  select cv.id into v_visit_id
  from public.customer_visits cv
  where cv.business_id = p_business_id
    and cv.source_appointment_id = v_appointment.id
  for update;

  if v_visit_id is null then
    insert into public.customer_visits (
      business_id, customer_id, service_name, professional_name,
      occurred_at, amount, notes, created_by, source_appointment_id
    ) values (
      p_business_id, v_appointment.customer_id, v_appointment.service_name_snapshot,
      v_appointment.professional_name_snapshot, now(), v_appointment.price_snapshot,
      nullif(btrim(v_appointment.customer_notes), ''), (select auth.uid()), v_appointment.id
    )
    on conflict (business_id, source_appointment_id)
      where source_appointment_id is not null
      do nothing
    returning id into v_visit_id;

    if v_visit_id is null then
      select cv.id into v_visit_id
      from public.customer_visits cv
      where cv.business_id = p_business_id
        and cv.source_appointment_id = v_appointment.id
      for update;
    end if;
  end if;

  if v_visit_id is null then
    raise exception 'agenda_completed_visit_missing' using errcode = '23503';
  end if;

  -- A função existente é a única responsável por aplicar as regras de
  -- elegibilidade, adesão, ledger append-only e emissão de recompensas.
  -- Sua chave por source_visit_id impede carimbo duplicado em retries.
  v_loyalty_result := public.record_loyalty_visit(v_visit_id);

  return jsonb_build_object(
    'status', 'completed',
    'appointment_id', v_appointment.id,
    'visit_id', v_visit_id,
    'loyalty', v_loyalty_result
  );
end;
$$;

revoke all on function public.staff_complete_appointment(uuid,uuid) from public, anon;
grant execute on function public.staff_complete_appointment(uuid,uuid) to authenticated;

comment on function public.staff_complete_appointment(uuid,uuid) is
  'Conclui o appointment, cria uma única visita e processa fidelidade pela regra canônica, atomicamente e com retry idempotente.';
