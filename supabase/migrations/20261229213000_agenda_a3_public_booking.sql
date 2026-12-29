-- ZORVIA A3 — agendamento público transacional, CRM e consentimentos separados.
alter table public.appointments
  add column public_reference uuid not null default gen_random_uuid(),
  add column public_idempotency_key text;
create unique index appointments_public_reference_uidx on public.appointments(public_reference);
create unique index appointments_public_idempotency_uidx
  on public.appointments(business_id, public_idempotency_key)
  where public_idempotency_key is not null;
alter table public.appointments
  add constraint appointments_public_idempotency_key_check
  check (public_idempotency_key is null or public_idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$');

create table public.customer_privacy_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  appointment_id uuid not null,
  purpose text not null check (purpose in ('appointment_data','loyalty_program','marketing_contact')),
  decision text not null check (decision in ('accepted','declined')),
  notice_version text not null check (char_length(notice_version) between 1 and 80),
  captured_at timestamptz not null default now(),
  capture_source text not null default 'public_qr' check (capture_source = 'public_qr'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  constraint customer_privacy_events_customer_business_fk
    foreign key (business_id, customer_id)
    references public.customers(business_id, id) on delete restrict,
  constraint customer_privacy_events_appointment_business_fk
    foreign key (business_id, appointment_id)
    references public.appointments(business_id, id) on delete cascade,
  constraint customer_privacy_events_appointment_purpose_uidx
    unique (appointment_id, purpose)
);
create index customer_privacy_events_customer_idx
  on public.customer_privacy_events(business_id, customer_id, captured_at desc);
alter table public.customer_privacy_events enable row level security;
revoke all on public.customer_privacy_events from public, anon, authenticated;
grant all on public.customer_privacy_events to service_role;

create or replace function public.public_entry_context(p_token_hash text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'logoUrl', b.logo_url, 'timezone', b.timezone),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description,
        'durationMinutes', s.duration_minutes, 'price', s.price
      ) order by s.name)
      from public.services s
      where s.business_id = b.id and s.is_active = true
    ), '[]'::jsonb),
    'professionals', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by p.display_name)
      from public.professionals p
      where p.business_id = b.id and p.is_active = true
    ), '[]'::jsonb),
    'loyaltyProgram', (
      select jsonb_build_object('active', true, 'name', lp.name, 'description', lp.description)
      from public.loyalty_programs lp
      where lp.business_id = b.id and lp.status = 'active'
      limit 1
    )
  )
  from public.business_entry_links l
  join public.businesses b on b.id = l.business_id
  where l.token_hash = p_token_hash and l.revoked_at is null
  limit 1;
$$;
revoke all on function public.public_entry_context(text) from public, anon, authenticated;
grant execute on function public.public_entry_context(text) to service_role;

create or replace function private.rotate_public_booking_card_link(
  p_business_id uuid,
  p_membership_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_program public.loyalty_programs%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at <= now() or p_expires_at > now() + interval '91 days' then
    raise exception 'invalid_public_card_link';
  end if;
  select lp.* into v_program
  from public.loyalty_memberships lm
  join public.loyalty_programs lp
    on lp.id = lm.program_id and lp.business_id = lm.business_id
  where lm.id = p_membership_id
    and lm.business_id = p_business_id
    and lm.status = 'active'
    and lm.consented_at is not null
    and lp.status = 'active'
  for update of lm, lp;
  if not found then return false; end if;

  update public.loyalty_card_links
  set revoked_at = now()
  where business_id = p_business_id
    and membership_id = p_membership_id
    and revoked_at is null;

  insert into public.loyalty_card_links(
    business_id, membership_id, token_hash, expires_at, created_by
  ) values (
    p_business_id, p_membership_id, p_token_hash, p_expires_at, v_program.created_by
  );
  return true;
end;
$$;
revoke all on function private.rotate_public_booking_card_link(uuid,uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function private.rotate_public_booking_card_link(uuid,uuid,text,timestamptz) to service_role;

create or replace function public.public_available_slots(
  p_token_hash text,
  p_service_id uuid,
  p_professional_id uuid,
  p_day date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_timezone text;
  v_duration integer;
  v_dow integer;
  v_prof record;
  v_open time;
  v_close time;
  v_closed boolean;
  v_found_hours boolean;
  v_local_start timestamp;
  v_start timestamptz;
  v_end timestamptz;
  v_slots jsonb := '[]'::jsonb;
begin
  select b.id, b.timezone into v_business_id, v_timezone
  from public.business_entry_links l
  join public.businesses b on b.id = l.business_id
  where l.token_hash = p_token_hash and l.revoked_at is null;
  if not found then return '[]'::jsonb; end if;

  if p_day is null
     or p_day < (now() at time zone v_timezone)::date
     or p_day > (now() at time zone v_timezone)::date + 60 then
    raise exception 'invalid_booking_day' using errcode = '22023';
  end if;

  select s.duration_minutes into v_duration
  from public.services s
  where s.id = p_service_id and s.business_id = v_business_id and s.is_active = true;
  if not found then return '[]'::jsonb; end if;
  v_dow := extract(dow from p_day)::integer;

  for v_prof in
    select p.id
    from public.professionals p
    where p.business_id = v_business_id
      and p.is_active = true
      and (p_professional_id is null or p.id = p_professional_id)
    order by p.display_name, p.id
  loop
    select
      case when pbh.id is not null then greatest(bh.opens_at, pbh.opens_at) else bh.opens_at end,
      case when pbh.id is not null then least(bh.closes_at, pbh.closes_at) else bh.closes_at end,
      case when pbh.id is not null then (bh.is_closed or pbh.is_closed) else bh.is_closed end
    into v_open, v_close, v_closed
    from public.business_hours bh
    left join public.professional_business_hours pbh
      on pbh.business_id = bh.business_id
      and pbh.professional_id = v_prof.id
      and pbh.day_of_week = bh.day_of_week
    where bh.business_id = v_business_id and bh.day_of_week = v_dow;
    v_found_hours := found;
    if not v_found_hours or coalesce(v_closed, true) or v_open is null or v_close is null then
      continue;
    end if;

    for v_local_start in
      select gs.slot_local
      from generate_series(
        p_day::timestamp + v_open,
        p_day::timestamp + v_close - make_interval(mins => v_duration),
        interval '15 minutes'
      ) as gs(slot_local)
    loop
      v_start := v_local_start at time zone v_timezone;
      v_end := v_start + make_interval(mins => v_duration);
      if v_start > now()
        and not exists (
          select 1 from public.calendar_reservations cr
          where cr.business_id = v_business_id
            and cr.professional_id = v_prof.id
            and cr.status = 'active'
            and tstzrange(cr.starts_at, cr.ends_at, '[)') && tstzrange(v_start, v_end, '[)')
        ) then
        v_slots := v_slots || jsonb_build_array(jsonb_build_object('startsAt', v_start));
      end if;
    end loop;
  end loop;

  return (
    select coalesce(jsonb_agg(jsonb_build_object('startsAt', q.starts_at) order by q.starts_at), '[]'::jsonb)
    from (
      select distinct (e.value->>'startsAt')::timestamptz as starts_at
      from jsonb_array_elements(v_slots) as e(value)
    ) q
  );
end;
$$;
revoke all on function public.public_available_slots(text,uuid,uuid,date) from public, anon, authenticated;
grant execute on function public.public_available_slots(text,uuid,uuid,date) to service_role;

create or replace function public.public_create_booking(
  p_token_hash text,
  p_service_id uuid,
  p_professional_id uuid,
  p_starts_at timestamptz,
  p_customer_name text,
  p_customer_phone text,
  p_booking_consent boolean,
  p_loyalty_consent boolean,
  p_marketing_consent boolean,
  p_idempotency_key text,
  p_card_token_hash text default null,
  p_card_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_timezone text;
  v_duration integer;
  v_service_name text;
  v_price numeric(10,2);
  v_phone text;
  v_name text;
  v_program public.loyalty_programs%rowtype;
  v_prof record;
  v_open time;
  v_close time;
  v_closed boolean;
  v_found_hours boolean;
  v_local_start timestamp;
  v_local_end timestamp;
  v_ends_at timestamptz;
  v_customer_id uuid;
  v_appointment_id uuid;
  v_reference uuid;
  v_membership_id uuid;
  v_existing public.appointments%rowtype;
  v_success boolean := false;
begin
  if p_booking_consent is distinct from true then
    return jsonb_build_object('error', 'booking_consent_required');
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,128}$' then
    return jsonb_build_object('error', 'invalid_request');
  end if;
  v_name := btrim(coalesce(p_customer_name, ''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object('error', 'invalid_customer_name');
  end if;
  v_phone := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  if char_length(v_phone) in (10, 11) then
    v_phone := '55' || v_phone;
  end if;
  if v_phone !~ '^55[1-9][0-9]{9,10}$' then
    return jsonb_build_object('error', 'invalid_whatsapp');
  end if;
  if p_starts_at is null or p_starts_at <= now() then
    return jsonb_build_object('error', 'slot_unavailable');
  end if;
  if p_loyalty_consent is true and (
    p_card_token_hash is null or p_card_token_hash !~ '^[0-9a-f]{64}$'
    or p_card_expires_at is null or p_card_expires_at <= now()
    or p_card_expires_at > now() + interval '91 days'
  ) then
    return jsonb_build_object('error', 'invalid_card_link');
  end if;

  select b.id, b.timezone into v_business_id, v_timezone
  from public.business_entry_links l
  join public.businesses b on b.id = l.business_id
  where l.token_hash = p_token_hash and l.revoked_at is null;
  if not found then return jsonb_build_object('error', 'entry_unavailable'); end if;

  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':' || p_idempotency_key, 0));
  select a.* into v_existing
  from public.appointments a
  where a.business_id = v_business_id and a.public_idempotency_key = p_idempotency_key;
  if found then
    if p_loyalty_consent is true then
      select lm.id into v_membership_id
      from public.loyalty_memberships lm
      join public.loyalty_programs lp on lp.id = lm.program_id and lp.business_id = lm.business_id
      where lm.business_id = v_business_id
        and lm.customer_id = v_existing.customer_id
        and lm.status = 'active'
        and lp.status = 'active'
      order by lm.joined_at desc
      limit 1;
    end if;
    if v_membership_id is not null and p_loyalty_consent is true then
      perform private.rotate_public_booking_card_link(v_business_id, v_membership_id, p_card_token_hash, p_card_expires_at);
    end if;
    return jsonb_build_object(
      'bookingReference', v_existing.public_reference,
      'startsAt', v_existing.starts_at,
      'endsAt', v_existing.ends_at,
      'serviceName', v_existing.service_name_snapshot,
      'professionalName', v_existing.professional_name_snapshot,
      'durationMinutes', v_existing.duration_minutes_snapshot,
      'price', v_existing.price_snapshot,
      'timezone', v_timezone,
      'loyaltyMembershipId', v_membership_id
    );
  end if;

  select s.duration_minutes, s.name, s.price
  into v_duration, v_service_name, v_price
  from public.services s
  where s.id = p_service_id and s.business_id = v_business_id and s.is_active = true;
  if not found then return jsonb_build_object('error', 'service_unavailable'); end if;

  v_local_start := p_starts_at at time zone v_timezone;
  v_ends_at := p_starts_at + make_interval(mins => v_duration);
  v_local_end := v_ends_at at time zone v_timezone;
  if v_local_start::date < (now() at time zone v_timezone)::date
    or v_local_start::date > (now() at time zone v_timezone)::date + 60
    or v_local_end::date <> v_local_start::date
    or extract(second from v_local_start) <> 0 then
    return jsonb_build_object('error', 'slot_unavailable');
  end if;

  for v_prof in
    select p.id, p.display_name
    from public.professionals p
    where p.business_id = v_business_id
      and p.is_active = true
      and (p_professional_id is null or p.id = p_professional_id)
    order by p.display_name, p.id
  loop
    select
      case when pbh.id is not null then greatest(bh.opens_at, pbh.opens_at) else bh.opens_at end,
      case when pbh.id is not null then least(bh.closes_at, pbh.closes_at) else bh.closes_at end,
      case when pbh.id is not null then (bh.is_closed or pbh.is_closed) else bh.is_closed end
    into v_open, v_close, v_closed
    from public.business_hours bh
    left join public.professional_business_hours pbh
      on pbh.business_id = bh.business_id
      and pbh.professional_id = v_prof.id
      and pbh.day_of_week = bh.day_of_week
    where bh.business_id = v_business_id
      and bh.day_of_week = extract(dow from v_local_start)::integer;
    v_found_hours := found;
    if not v_found_hours or coalesce(v_closed, true)
      or v_open is null or v_close is null
      or v_local_start::time < v_open
      or v_local_end::time > v_close
      or mod(extract(epoch from (v_local_start - (v_local_start::date + v_open)))::integer, 900) <> 0 then
      continue;
    end if;

    if exists (
      select 1 from public.calendar_reservations cr
      where cr.business_id = v_business_id
        and cr.professional_id = v_prof.id
        and cr.status = 'active'
        and tstzrange(cr.starts_at, cr.ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
    ) then
      continue;
    end if;

    begin
      insert into public.customers(business_id, full_name, phone, communication_consent)
      values (v_business_id, v_name, v_phone, coalesce(p_marketing_consent, false))
      returning id into v_customer_id;

      insert into public.appointments(
        business_id, customer_id, service_id, professional_id, starts_at, ends_at,
        source, service_name_snapshot, duration_minutes_snapshot, price_snapshot,
        professional_name_snapshot, public_idempotency_key
      ) values (
        v_business_id, v_customer_id, p_service_id, v_prof.id, p_starts_at, v_ends_at,
        'public_qr', v_service_name, v_duration, v_price, v_prof.display_name, p_idempotency_key
      )
      returning id, public_reference into v_appointment_id, v_reference;

      insert into public.calendar_reservations(
        business_id, professional_id, appointment_id, reservation_type, starts_at, ends_at, status
      ) values (
        v_business_id, v_prof.id, v_appointment_id, 'appointment', p_starts_at, v_ends_at, 'active'
      );

      insert into public.customer_privacy_events(
        business_id, customer_id, appointment_id, purpose, decision, notice_version
      ) values
        (v_business_id, v_customer_id, v_appointment_id, 'appointment_data', 'accepted', '2026-12-29-v1'),
        (v_business_id, v_customer_id, v_appointment_id, 'loyalty_program', case when p_loyalty_consent then 'accepted' else 'declined' end, '2026-12-29-v1'),
        (v_business_id, v_customer_id, v_appointment_id, 'marketing_contact', case when p_marketing_consent then 'accepted' else 'declined' end, '2026-12-29-v1');

      if p_loyalty_consent is true then
        select lp.* into v_program
        from public.loyalty_programs lp
        where lp.business_id = v_business_id and lp.status = 'active'
        limit 1
        for update;
        if found then
          insert into public.loyalty_memberships(
            business_id, program_id, customer_id, status, consented_at, consent_method
          ) values (
            v_business_id, v_program.id, v_customer_id, 'active', now(), 'digital'
          )
          returning id into v_membership_id;
          perform private.rotate_public_booking_card_link(
            v_business_id, v_membership_id, p_card_token_hash, p_card_expires_at
          );
        end if;
      end if;

      v_success := true;
      exit;
    exception when exclusion_violation then
      v_customer_id := null;
      v_appointment_id := null;
      v_membership_id := null;
    end;
  end loop;

  if not v_success then
    return jsonb_build_object('error', 'slot_unavailable');
  end if;

  return jsonb_build_object(
    'bookingReference', v_reference,
    'startsAt', p_starts_at,
    'endsAt', v_ends_at,
    'serviceName', v_service_name,
    'professionalName', v_prof.display_name,
    'durationMinutes', v_duration,
    'price', v_price,
    'timezone', v_timezone,
    'loyaltyMembershipId', v_membership_id
  );
end;
$$;
revoke all on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz) to service_role;
