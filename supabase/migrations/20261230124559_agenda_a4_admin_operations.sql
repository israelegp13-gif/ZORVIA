-- ZORVIA A4 — operações administrativas da agenda.
-- A1 já fornece appointments/calendar_reservations e a exclusion constraint
-- calendar_reservations_no_overlap. Esta fase só adiciona operações atômicas.
create or replace function private.is_business_agenda_manager(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and private.has_business_role(target_business_id, array['owner','admin']::text[]);
$$;
revoke all on function private.is_business_agenda_manager(uuid) from public, anon, authenticated;

create or replace function public.staff_create_appointment(
  p_business_id uuid,
  p_customer_id uuid,
  p_service_id uuid,
  p_professional_id uuid,
  p_starts_at timestamptz,
  p_customer_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.services%rowtype;
  v_professional public.professionals%rowtype;
  v_appointment_id uuid;
  v_ends_at timestamptz;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;
  if p_starts_at is null or p_starts_at <= now()
     or p_customer_notes is not null and char_length(p_customer_notes) > 1000 then
    raise exception 'agenda_invalid_input' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.customers c
    where c.id = p_customer_id and c.business_id = p_business_id
  ) then raise exception 'agenda_customer_unavailable' using errcode = '23503'; end if;
  select s.* into v_service from public.services s
  where s.id = p_service_id and s.business_id = p_business_id and s.is_active = true;
  if not found then raise exception 'agenda_service_unavailable' using errcode = '23503'; end if;
  select p.* into v_professional from public.professionals p
  where p.id = p_professional_id and p.business_id = p_business_id and p.is_active = true;
  if not found then raise exception 'agenda_professional_unavailable' using errcode = '23503'; end if;
  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_minutes);

  insert into public.appointments(
    business_id, customer_id, service_id, professional_id, starts_at, ends_at,
    source, service_name_snapshot, duration_minutes_snapshot, price_snapshot,
    professional_name_snapshot, customer_notes
  ) values (
    p_business_id, p_customer_id, p_service_id, p_professional_id, p_starts_at, v_ends_at,
    'staff', v_service.name, v_service.duration_minutes, v_service.price,
    v_professional.display_name, nullif(btrim(p_customer_notes), '')
  ) returning id into v_appointment_id;

  insert into public.calendar_reservations(
    business_id, professional_id, appointment_id, reservation_type, starts_at, ends_at, status
  ) values (p_business_id, p_professional_id, v_appointment_id, 'appointment', p_starts_at, v_ends_at, 'active');
  return v_appointment_id;
exception when exclusion_violation then
  raise exception 'agenda_slot_unavailable' using errcode = '23P01';
end;
$$;

create or replace function public.staff_reschedule_appointment(
  p_business_id uuid,
  p_appointment_id uuid,
  p_service_id uuid,
  p_professional_id uuid,
  p_starts_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_service public.services%rowtype;
  v_professional public.professionals%rowtype;
  v_ends_at timestamptz;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;
  if p_starts_at is null or p_starts_at <= now() then
    raise exception 'agenda_invalid_input' using errcode = '22023';
  end if;
  select a.* into v_appointment from public.appointments a
  where a.id = p_appointment_id and a.business_id = p_business_id
  for update;
  if not found or v_appointment.status <> 'confirmed' then
    raise exception 'agenda_appointment_unavailable' using errcode = 'P0002';
  end if;
  select s.* into v_service from public.services s
  where s.id = p_service_id and s.business_id = p_business_id and s.is_active = true;
  if not found then raise exception 'agenda_service_unavailable' using errcode = '23503'; end if;
  select p.* into v_professional from public.professionals p
  where p.id = p_professional_id and p.business_id = p_business_id and p.is_active = true;
  if not found then raise exception 'agenda_professional_unavailable' using errcode = '23503'; end if;
  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_minutes);

  update public.calendar_reservations
  set professional_id = p_professional_id, starts_at = p_starts_at, ends_at = v_ends_at
  where appointment_id = p_appointment_id and business_id = p_business_id
    and reservation_type = 'appointment' and status = 'active';
  if not found then raise exception 'agenda_reservation_missing' using errcode = '23503'; end if;

  update public.appointments
  set service_id = p_service_id, professional_id = p_professional_id,
      starts_at = p_starts_at, ends_at = v_ends_at,
      service_name_snapshot = v_service.name,
      duration_minutes_snapshot = v_service.duration_minutes,
      price_snapshot = v_service.price,
      professional_name_snapshot = v_professional.display_name
  where id = p_appointment_id and business_id = p_business_id;
  return p_appointment_id;
exception when exclusion_violation then
  raise exception 'agenda_slot_unavailable' using errcode = '23P01';
end;
$$;

create or replace function public.staff_cancel_appointment(
  p_business_id uuid,
  p_appointment_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_appointment public.appointments%rowtype;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'agenda_cancellation_reason_required' using errcode = '22023';
  end if;
  select a.* into v_appointment from public.appointments a
  where a.id = p_appointment_id and a.business_id = p_business_id
  for update;
  if not found or v_appointment.status not in ('confirmed','checked_in') then
    raise exception 'agenda_appointment_unavailable' using errcode = 'P0002';
  end if;
  update public.appointments
  set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
      cancellation_reason = btrim(p_reason)
  where id = p_appointment_id and business_id = p_business_id;
  return p_appointment_id;
end;
$$;

create or replace function public.staff_create_calendar_block(
  p_business_id uuid,
  p_professional_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_block_id uuid;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;
  if p_starts_at is null or p_ends_at is null or p_starts_at <= now()
     or p_ends_at <= p_starts_at or p_reason is null
     or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'agenda_invalid_block' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.professionals p
    where p.id = p_professional_id and p.business_id = p_business_id and p.is_active = true
  ) then raise exception 'agenda_professional_unavailable' using errcode = '23503'; end if;
  insert into public.calendar_reservations(
    business_id, professional_id, reservation_type, starts_at, ends_at, status, block_reason, created_by
  ) values (p_business_id, p_professional_id, 'block', p_starts_at, p_ends_at, 'active', btrim(p_reason), auth.uid())
  returning id into v_block_id;
  return v_block_id;
exception when exclusion_violation then
  raise exception 'agenda_slot_unavailable' using errcode = '23P01';
end;
$$;

create or replace function public.staff_release_calendar_block(
  p_business_id uuid,
  p_block_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'agenda_manager_required' using errcode = '42501';
  end if;
  update public.calendar_reservations
  set status = 'released'
  where id = p_block_id and business_id = p_business_id
    and reservation_type = 'block' and status = 'active';
  if not found then raise exception 'agenda_block_unavailable' using errcode = 'P0002'; end if;
  return p_block_id;
end;
$$;

revoke all on function public.staff_create_appointment(uuid,uuid,uuid,uuid,timestamptz,text) from public, anon;
revoke all on function public.staff_reschedule_appointment(uuid,uuid,uuid,uuid,timestamptz) from public, anon;
revoke all on function public.staff_cancel_appointment(uuid,uuid,text) from public, anon;
revoke all on function public.staff_create_calendar_block(uuid,uuid,timestamptz,timestamptz,text) from public, anon;
revoke all on function public.staff_release_calendar_block(uuid,uuid) from public, anon;
grant execute on function public.staff_create_appointment(uuid,uuid,uuid,uuid,timestamptz,text) to authenticated;
grant execute on function public.staff_reschedule_appointment(uuid,uuid,uuid,uuid,timestamptz) to authenticated;
grant execute on function public.staff_cancel_appointment(uuid,uuid,text) to authenticated;
grant execute on function public.staff_create_calendar_block(uuid,uuid,timestamptz,timestamptz,text) to authenticated;
grant execute on function public.staff_release_calendar_block(uuid,uuid) to authenticated;
