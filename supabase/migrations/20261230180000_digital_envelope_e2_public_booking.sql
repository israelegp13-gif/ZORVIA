-- ZORVIA E2 — Laço Digital: public envelope opening and agenda booking.
-- E2 extends the existing public booking RPC to accept a sealed envelope token.
-- Reservation and appointment remain one database transaction.

create or replace function public.public_digital_envelope_context(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_envelope public.digital_envelopes%rowtype;
  v_campaign public.digital_envelope_campaigns%rowtype;
  v_business public.businesses%rowtype;
begin
  select e.* into v_envelope
  from public.digital_envelopes e
  join public.digital_envelope_campaigns c on c.business_id=e.business_id and c.id=e.campaign_id
  where e.token_hash=p_token_hash
    and e.status in ('sealed','opened')
    and c.status in ('active','scheduled') and current_date between c.starts_on and c.ends_on
  for update of e;
  if not found then return null; end if;

  update public.digital_envelopes set status='opened'
  where id=v_envelope.id and status='sealed';
  update public.digital_envelope_campaigns set status='active'
  where business_id=v_envelope.business_id and id=v_envelope.campaign_id
    and status='scheduled' and starts_on<=current_date;

  select * into v_campaign from public.digital_envelope_campaigns
  where business_id=v_envelope.business_id and id=v_envelope.campaign_id;
  select * into v_business from public.businesses where id=v_envelope.business_id;

  return jsonb_build_object(
    'business',jsonb_build_object('name',v_business.name,'logoUrl',v_business.logo_url,'timezone',v_business.timezone),
    'campaign',jsonb_build_object('name',v_campaign.name,'startsOn',v_campaign.starts_on,'endsOn',v_campaign.ends_on),
    'envelope',jsonb_build_object('number',v_envelope.envelope_number,'status','opened'),
    'gifts',jsonb_build_object('customerGift',v_campaign.customer_gift,'friendGift',v_campaign.friend_gift),
    'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'description',s.description,'durationMinutes',s.duration_minutes,'price',s.price) order by s.name)
      from public.digital_envelope_campaign_services cs join public.services s on s.business_id=cs.business_id and s.id=cs.service_id
      where cs.business_id=v_envelope.business_id and cs.campaign_id=v_envelope.campaign_id and s.is_active and s.price>0),'[]'::jsonb),
    'professionals',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name)
      from public.professionals p where p.business_id=v_envelope.business_id and p.is_active),'[]'::jsonb)
  );
end;
$$;
revoke all on function public.public_digital_envelope_context(text) from public,anon,authenticated;
grant execute on function public.public_digital_envelope_context(text) to service_role;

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
  v_envelope_id uuid;
  v_campaign_id uuid;
  v_is_envelope boolean := false;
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
  if not found then
    select e.id,e.campaign_id,b.id,b.timezone
      into v_envelope_id,v_campaign_id,v_business_id,v_timezone
    from public.digital_envelopes e
    join public.digital_envelope_campaigns c on c.business_id=e.business_id and c.id=e.campaign_id
    join public.businesses b on b.id=e.business_id
    where e.token_hash=p_token_hash and e.status in ('sealed','opened')
      and c.status in ('active','scheduled') and current_date between c.starts_on and c.ends_on;
    if not found then return '[]'::jsonb; end if;
    v_is_envelope := true;
  end if;

  if p_day is null
     or p_day < (now() at time zone v_timezone)::date
     or p_day > (now() at time zone v_timezone)::date + 60 then
    raise exception 'invalid_booking_day' using errcode = '22023';
  end if;

  select s.duration_minutes into v_duration
  from public.services s
  where s.id = p_service_id and s.business_id = v_business_id and s.is_active = true
    and (not v_is_envelope or exists (
      select 1 from public.digital_envelope_campaign_services cs
      where cs.business_id=v_business_id and cs.campaign_id=v_campaign_id and cs.service_id=s.id and s.price>0
    ));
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
revoke all on function public.public_available_slots(text,uuid,uuid,date) from public,anon,authenticated;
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
  v_envelope_id uuid;
  v_campaign_id uuid;
  v_envelope_status text;
  v_is_envelope boolean := false;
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
  if not found then
    select e.id,e.campaign_id,e.status,b.id,b.timezone
      into v_envelope_id,v_campaign_id,v_envelope_status,v_business_id,v_timezone
    from public.digital_envelopes e
    join public.digital_envelope_campaigns c on c.business_id=e.business_id and c.id=e.campaign_id
    join public.businesses b on b.id=e.business_id
    where e.token_hash=p_token_hash and e.status in ('sealed','opened','reserved')
      and c.status in ('active','scheduled') and current_date between c.starts_on and c.ends_on
    for update of e;
    if not found then return jsonb_build_object('error', 'entry_unavailable'); end if;
    v_is_envelope := true;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':' || p_idempotency_key, 0));
  select a.* into v_existing
  from public.appointments a
  where a.business_id = v_business_id and a.public_idempotency_key = p_idempotency_key;
  if found then
    if v_is_envelope and (v_envelope_status <> 'reserved' or not exists (
      select 1 from public.digital_envelopes e where e.id=v_envelope_id and e.reserved_appointment_id=v_existing.id
    )) then
      return jsonb_build_object('error','envelope_unavailable');
    end if;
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

  if v_is_envelope and v_envelope_status='reserved' then
    return jsonb_build_object('error','envelope_unavailable');
  end if;

  select s.duration_minutes, s.name, s.price
  into v_duration, v_service_name, v_price
  from public.services s
  where s.id = p_service_id and s.business_id = v_business_id and s.is_active = true
    and (not v_is_envelope or exists (
      select 1 from public.digital_envelope_campaign_services cs
      where cs.business_id=v_business_id and cs.campaign_id=v_campaign_id and cs.service_id=s.id and s.price>0
    ));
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
      if v_is_envelope then
        perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':' || v_campaign_id::text || ':' || v_phone,0));
        if exists (
          select 1
          from public.customers c
          join public.digital_envelopes e
            on e.business_id=c.business_id and e.claimed_customer_id=c.id
          where c.business_id=v_business_id
            and e.campaign_id=v_campaign_id
            and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=v_phone
        ) then
          return jsonb_build_object('error','envelope_unavailable');
        end if;
        select c.id into v_customer_id
        from public.customers c
        where c.business_id=v_business_id
          and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=v_phone
        order by c.created_at
        limit 1
        for update;
      end if;
      if v_customer_id is null then
        insert into public.customers(business_id, full_name, phone, communication_consent)
        values (v_business_id, v_name, v_phone, coalesce(p_marketing_consent, false))
        returning id into v_customer_id;
      end if;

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

      if v_is_envelope then
        update public.digital_envelopes
        set status='reserved',claimed_customer_id=v_customer_id,reserved_appointment_id=v_appointment_id
        where id=v_envelope_id and status in ('sealed','opened') and claimed_customer_id is null;
        if not found then raise exception 'digital_envelope_unavailable'; end if;
      end if;

      v_success := true;
      exit;
    exception when unique_violation then
      if v_is_envelope then return jsonb_build_object('error','envelope_unavailable'); else raise; end if;
    when exclusion_violation then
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
revoke all on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz) to service_role;

-- Preserve A8 reminder consent wrapper while resolving envelope bookings.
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
  p_card_token_hash text,
  p_card_expires_at timestamptz,
  p_reminder_consent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_business_id uuid;
  v_appointment_id uuid;
  v_customer_id uuid;
begin
  v_result := public.public_create_booking(
    p_token_hash,p_service_id,p_professional_id,p_starts_at,
    p_customer_name,p_customer_phone,p_booking_consent,
    p_loyalty_consent,p_marketing_consent,p_idempotency_key,
    p_card_token_hash,p_card_expires_at
  );
  if v_result is null or v_result ? 'error' then return v_result; end if;

  select b.id into v_business_id
  from public.business_entry_links l
  join public.businesses b on b.id=l.business_id
  where l.token_hash=p_token_hash and l.revoked_at is null;
  if v_business_id is null then
    select e.business_id into v_business_id
    from public.digital_envelopes e
    join public.appointments a on a.business_id=e.business_id and a.id=e.reserved_appointment_id
    where e.token_hash=p_token_hash
      and a.public_reference=(v_result->>'bookingReference')::uuid
      and e.status='reserved';
  end if;
  if v_business_id is null then return v_result; end if;

  select a.id,a.customer_id into v_appointment_id,v_customer_id
  from public.appointments a
  where a.business_id=v_business_id
    and a.public_reference=(v_result->>'bookingReference')::uuid;
  if not found then return v_result; end if;

  if not exists (
    select 1 from public.customer_privacy_events e
    where e.appointment_id=v_appointment_id and e.purpose='whatsapp_reminders'
  ) then
    insert into public.customer_privacy_events(
      business_id,customer_id,appointment_id,purpose,decision,notice_version
    ) values (
      v_business_id,v_customer_id,v_appointment_id,'whatsapp_reminders',
      case when p_reminder_consent then 'accepted' else 'declined' end,
      '2026-12-30-a8-v1'
    );

    update public.appointments
    set whatsapp_reminder_consent_at=case when p_reminder_consent then now() else null end,
        whatsapp_reminder_consent_version=case when p_reminder_consent then '2026-12-30-a8-v1' else null end
    where id=v_appointment_id and business_id=v_business_id;
  end if;
  return v_result;
end;
$$;

revoke all on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz,boolean) to service_role;
