-- ZORVIA A5 — check-in público e fila de balcão.
-- Reutiliza walk_in_queue (A1), cria appointment somente após validação/atribuição.
alter table public.walk_in_queue
  add column appointment_id uuid,
  add column public_reference uuid not null default gen_random_uuid(),
  add column public_idempotency_key text,
  add column queue_consent_at timestamptz,
  add column queue_notice_version text,
  add column source text not null default 'staff'
    check (source in ('public_qr','staff')),
  add constraint walk_in_queue_appointment_business_fk
    foreign key (business_id, appointment_id)
    references public.appointments (business_id, id) on delete restrict,
  add constraint walk_in_queue_public_reference_key unique (public_reference),
  add constraint walk_in_queue_public_idempotency_check
    check (public_idempotency_key is null or public_idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  add constraint walk_in_queue_public_consent_check
    check (source <> 'public_qr' or (queue_consent_at is not null and char_length(coalesce(queue_notice_version,'')) between 1 and 80));

create unique index walk_in_queue_public_idempotency_uidx
  on public.walk_in_queue (business_id, public_idempotency_key)
  where public_idempotency_key is not null;
create unique index walk_in_queue_appointment_uidx
  on public.walk_in_queue (appointment_id)
  where appointment_id is not null;

create or replace function private.can_operate_walk_in_queue(
  p_business_id uuid,
  p_professional_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = (select auth.uid())
      and (
        bm.role in ('owner','admin','manager','attendant')
        or (
          bm.role = 'professional'
          and p_professional_id is not null
          and exists (
            select 1 from public.professionals p
            where p.business_id = p_business_id
              and p.user_id = (select auth.uid())
              and p.id = p_professional_id
          )
        )
      )
  );
$$;
revoke all on function private.can_operate_walk_in_queue(uuid,uuid) from public, anon, authenticated;

create or replace function public.public_join_walk_in_queue(
  p_token_hash text,
  p_service_id uuid,
  p_preferred_professional_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_queue_consent boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_timezone text;
  v_queue_date date;
  v_name text;
  v_phone text;
  v_customer_id uuid;
  v_position integer;
  v_queue public.walk_in_queue%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
     or p_queue_consent is distinct from true
     or p_idempotency_key is null
     or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,128}$' then
    return jsonb_build_object('error','invalid_request');
  end if;
  v_name := btrim(coalesce(p_customer_name,''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object('error','invalid_customer_name');
  end if;
  v_phone := regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g');
  if char_length(v_phone) in (10,11) then v_phone := '55' || v_phone; end if;
  if v_phone !~ '^55[1-9][0-9]{9,10}$' then
    return jsonb_build_object('error','invalid_whatsapp');
  end if;

  select b.id,b.timezone into v_business_id,v_timezone
  from public.business_entry_links l
  join public.businesses b on b.id=l.business_id
  where l.token_hash=p_token_hash and l.revoked_at is null;
  if not found then return jsonb_build_object('error','entry_unavailable'); end if;

  if not exists (
    select 1 from public.services s
    where s.id=p_service_id and s.business_id=v_business_id and s.is_active=true
  ) then return jsonb_build_object('error','service_unavailable'); end if;
  if p_preferred_professional_id is not null and not exists (
    select 1 from public.professionals p
    where p.id=p_preferred_professional_id and p.business_id=v_business_id and p.is_active=true
  ) then return jsonb_build_object('error','professional_unavailable'); end if;

  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':queue:' || p_idempotency_key,0));
  select q.* into v_queue
  from public.walk_in_queue q
  where q.business_id=v_business_id and q.public_idempotency_key=p_idempotency_key;
  if found then
    return jsonb_build_object(
      'queueReference',v_queue.public_reference,'queueDate',v_queue.queue_date,
      'position',v_queue.position,'status',v_queue.status
    );
  end if;

  v_queue_date := (now() at time zone coalesce(v_timezone,'America/Sao_Paulo'))::date;
  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':queue-day:' || v_queue_date::text,0));

  -- Vincula ao CRM do mesmo estabelecimento pelo telefone; nunca concede marketing consent.
  perform pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':phone:' || v_phone,0));
  select c.id into v_customer_id
  from public.customers c
  where c.business_id=v_business_id
    and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=v_phone
  order by c.created_at
  limit 1
  for update;
  if v_customer_id is null then
    insert into public.customers(business_id,full_name,phone,communication_consent)
    values(v_business_id,v_name,v_phone,false)
    returning id into v_customer_id;
  end if;

  select coalesce(max(q.position),0)+1 into v_position
  from public.walk_in_queue q
  where q.business_id=v_business_id and q.queue_date=v_queue_date
    and q.status in ('waiting_validation','accepted','in_service');

  insert into public.walk_in_queue(
    business_id,customer_id,service_id,preferred_professional_id,status,
    queue_date,position,queue_consent_at,queue_notice_version,
    source,public_idempotency_key
  ) values (
    v_business_id,v_customer_id,p_service_id,p_preferred_professional_id,
    'waiting_validation',v_queue_date,v_position,now(),'2026-12-30-v1',
    'public_qr',p_idempotency_key
  )
  returning * into v_queue;

  return jsonb_build_object(
    'queueReference',v_queue.public_reference,'queueDate',v_queue.queue_date,
    'position',v_queue.position,'status',v_queue.status
  );
end;
$$;
revoke all on function public.public_join_walk_in_queue(text,uuid,uuid,text,text,boolean,text) from public, anon, authenticated;
grant execute on function public.public_join_walk_in_queue(text,uuid,uuid,text,text,boolean,text) to service_role;

create or replace function public.staff_accept_walk_in_queue(
  p_business_id uuid,
  p_queue_id uuid,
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
  v_queue public.walk_in_queue%rowtype;
  v_service public.services%rowtype;
  v_professional public.professionals%rowtype;
  v_appointment_id uuid;
  v_ends_at timestamptz;
  v_timezone text;
begin
  if not private.can_operate_walk_in_queue(p_business_id,p_professional_id) then
    raise exception 'walk_in_operator_required' using errcode='42501';
  end if;
  if p_starts_at is null or p_starts_at<=now()
     or p_customer_notes is not null and char_length(p_customer_notes)>1000 then
    raise exception 'walk_in_invalid_input' using errcode='22023';
  end if;
  select q.* into v_queue
  from public.walk_in_queue q
  where q.id=p_queue_id and q.business_id=p_business_id
  for update;
  if not found or v_queue.status<>'waiting_validation' then
    raise exception 'walk_in_queue_unavailable' using errcode='P0002';
  end if;
  select coalesce(b.timezone,'America/Sao_Paulo') into v_timezone
  from public.businesses b where b.id=p_business_id;
  if (p_starts_at at time zone v_timezone)::date <> v_queue.queue_date then
    raise exception 'walk_in_same_day_required' using errcode='22023';
  end if;
  select s.* into v_service from public.services s
  where s.id=v_queue.service_id and s.business_id=p_business_id and s.is_active=true;
  if not found then raise exception 'walk_in_service_unavailable' using errcode='23503'; end if;
  select p.* into v_professional from public.professionals p
  where p.id=p_professional_id and p.business_id=p_business_id and p.is_active=true;
  if not found then raise exception 'walk_in_professional_unavailable' using errcode='23503'; end if;
  v_ends_at:=p_starts_at+make_interval(mins=>v_service.duration_minutes);

  insert into public.appointments(
    business_id,customer_id,service_id,professional_id,starts_at,ends_at,
    source,service_name_snapshot,duration_minutes_snapshot,price_snapshot,
    professional_name_snapshot,customer_notes
  ) values (
    p_business_id,v_queue.customer_id,v_service.id,p_professional_id,p_starts_at,v_ends_at,
    'walk_in',v_service.name,v_service.duration_minutes,v_service.price,
    v_professional.display_name,nullif(btrim(p_customer_notes),'')
  ) returning id into v_appointment_id;

  insert into public.calendar_reservations(
    business_id,professional_id,appointment_id,reservation_type,starts_at,ends_at,status
  ) values (
    p_business_id,p_professional_id,v_appointment_id,'appointment',p_starts_at,v_ends_at,'active'
  );

  update public.walk_in_queue
  set status='accepted',assigned_professional_id=p_professional_id,
      appointment_id=v_appointment_id,validated_at=now(),validated_by=auth.uid()
  where id=p_queue_id and business_id=p_business_id;
  return v_appointment_id;
exception when exclusion_violation then
  raise exception 'walk_in_slot_unavailable' using errcode='23P01';
end;
$$;

create or replace function public.staff_decline_walk_in_queue(
  p_business_id uuid,
  p_queue_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_queue public.walk_in_queue%rowtype;
begin
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'walk_in_reason_required' using errcode='22023';
  end if;
  select q.* into v_queue
  from public.walk_in_queue q
  where q.id=p_queue_id and q.business_id=p_business_id
  for update;
  if not found or v_queue.status<>'waiting_validation' then
    raise exception 'walk_in_queue_unavailable' using errcode='P0002';
  end if;
  if not private.can_operate_walk_in_queue(
    p_business_id,coalesce(v_queue.assigned_professional_id,v_queue.preferred_professional_id)
  ) then
    raise exception 'walk_in_operator_required' using errcode='42501';
  end if;
  update public.walk_in_queue
  set status='declined',validated_at=now(),validated_by=auth.uid(),
      notes=left(concat_ws(E'\n',notes,'Recusa: '||btrim(p_reason)),1000)
  where id=p_queue_id and business_id=p_business_id;
  return p_queue_id;
end;
$$;

revoke all on function public.staff_accept_walk_in_queue(uuid,uuid,uuid,timestamptz,text) from public,anon;
revoke all on function public.staff_decline_walk_in_queue(uuid,uuid,text) from public,anon;
grant execute on function public.staff_accept_walk_in_queue(uuid,uuid,uuid,timestamptz,text) to authenticated;
grant execute on function public.staff_decline_walk_in_queue(uuid,uuid,text) to authenticated;
