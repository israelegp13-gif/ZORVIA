-- ZORVIA E4 — Laço Digital: campaign analytics and verified paid revenue.
-- Historical envelopes known to have been opened are backfilled conservatively.
alter table public.digital_envelopes
  add column if not exists opened_at timestamptz;

update public.digital_envelopes
set opened_at = coalesce(updated_at, created_at)
where opened_at is null and status in ('opened','reserved','redeemed');

alter table public.customer_visits
  add column if not exists payment_status text not null default 'pending',
  add column if not exists paid_at timestamptz;

alter table public.customer_visits
  add constraint customer_visits_payment_status_check
  check (payment_status in ('pending','paid'));

create or replace function private.sync_customer_visit_paid_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_status = 'paid' then
    new.paid_at := coalesce(new.paid_at, now());
  else
    new.paid_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists customer_visits_sync_paid_at on public.customer_visits;
create trigger customer_visits_sync_paid_at
before insert or update of payment_status, paid_at on public.customer_visits
for each row execute function private.sync_customer_visit_paid_at();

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
  v_voucher public.digital_friend_vouchers%rowtype;
  v_friend_token text;
  v_expiry timestamptz;
begin
  select e.* into v_envelope
  from public.digital_envelopes e
  join public.digital_envelope_campaigns c on c.business_id=e.business_id and c.id=e.campaign_id
  join public.businesses b on b.id=e.business_id
  where e.token_hash=p_token_hash
    and e.status in ('sealed','opened')
    and c.status in ('active','scheduled') and (now() at time zone b.timezone)::date between c.starts_on and c.ends_on
  for update of e;
  if not found then return null; end if;

  update public.digital_envelopes set status='opened', opened_at=coalesce(opened_at,now())
  where id=v_envelope.id and status='sealed';
  select * into v_business from public.businesses where id=v_envelope.business_id;
  update public.digital_envelope_campaigns set status='active'
  where business_id=v_envelope.business_id and id=v_envelope.campaign_id
    and status='scheduled' and starts_on<=(now() at time zone v_business.timezone)::date;

  select * into v_campaign from public.digital_envelope_campaigns
  where business_id=v_envelope.business_id and id=v_envelope.campaign_id;

  select * into v_voucher from public.digital_friend_vouchers
  where business_id=v_envelope.business_id and envelope_id=v_envelope.id
  for update;
  if not found then return null; end if;

  if v_voucher.status='reserved' and v_voucher.referred_customer_id is null then
    v_friend_token := encode(extensions.gen_random_bytes(32),'hex');
    v_expiry := least(
      now() + interval '30 days',
      ((v_campaign.ends_on + 1)::timestamp at time zone v_business.timezone) - interval '1 microsecond'
    );
    if v_expiry <= now() then
      update public.digital_friend_vouchers set status='expired',expires_at=now()
      where id=v_voucher.id;
    else
      update public.digital_friend_vouchers
      set token_hash=encode(extensions.digest(convert_to(v_friend_token,'UTF8'),'sha256'),'hex'),
          status='issued',expires_at=v_expiry,issued_at=now()
      where id=v_voucher.id;
    end if;
  elsif v_voucher.status='issued' then
    v_expiry := v_voucher.expires_at;
  end if;

  return jsonb_build_object(
    'business',jsonb_build_object('name',v_business.name,'logoUrl',v_business.logo_url,'timezone',v_business.timezone),
    'campaign',jsonb_build_object('name',v_campaign.name,'startsOn',v_campaign.starts_on,'endsOn',v_campaign.ends_on),
    'envelope',jsonb_build_object('number',v_envelope.envelope_number,'status','opened'),
    'gifts',jsonb_build_object('customerGift',v_campaign.customer_gift,'friendGift',v_campaign.friend_gift),
    'friendVoucher',jsonb_build_object(
      'token',v_friend_token,
      'expiresAt',v_expiry,
      'available',v_voucher.status in ('reserved','issued')
    ),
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

create or replace function public.set_customer_visit_payment_status(
  p_business_id uuid,
  p_visit_id uuid,
  p_payment_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit public.customer_visits%rowtype;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'business_manager_required' using errcode = '42501';
  end if;
  if p_payment_status not in ('pending','paid') then
    raise exception 'invalid_payment_status' using errcode = '22023';
  end if;

  update public.customer_visits
  set payment_status = p_payment_status
  where business_id = p_business_id
    and id = p_visit_id
    and reversed_at is null
  returning * into v_visit;

  if not found then
    raise exception 'customer_visit_unavailable' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id',v_visit.id,
    'payment_status',v_visit.payment_status,
    'paid_at',v_visit.paid_at
  );
end;
$$;

revoke all on function public.set_customer_visit_payment_status(uuid,uuid,text) from public,anon;
grant execute on function public.set_customer_visit_payment_status(uuid,uuid,text) to authenticated;

create or replace function public.get_digital_envelope_campaign_results(
  p_business_id uuid,
  p_campaign_id uuid default null,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_from date;
  v_to date;
  v_today date;
  v_summary jsonb;
begin
  if not private.is_business_agenda_manager(p_business_id) then
    raise exception 'business_manager_required' using errcode = '42501';
  end if;

  select b.timezone into v_timezone
  from public.businesses b
  where b.id = p_business_id;
  if not found then
    raise exception 'business_unavailable' using errcode = 'P0002';
  end if;

  v_today := (now() at time zone v_timezone)::date;
  v_from := coalesce(p_from, v_today - 29);
  v_to := coalesce(p_to, v_today);
  if v_from > v_to then
    raise exception 'invalid_results_period' using errcode = '22023';
  end if;
  if p_campaign_id is not null and not exists (
    select 1 from public.digital_envelope_campaigns c
    where c.business_id = p_business_id and c.id = p_campaign_id
  ) then
    raise exception 'campaign_unavailable' using errcode = 'P0002';
  end if;

  with campaign_appointments as (
    select e.business_id,e.campaign_id,e.reserved_appointment_id as appointment_id
    from public.digital_envelopes e
    where e.business_id=p_business_id
      and (p_campaign_id is null or e.campaign_id=p_campaign_id)
      and e.reserved_appointment_id is not null
    union
    select v.business_id,v.campaign_id,v.reserved_appointment_id
    from public.digital_friend_vouchers v
    where v.business_id=p_business_id
      and (p_campaign_id is null or v.campaign_id=p_campaign_id)
      and v.reserved_appointment_id is not null
  ),
  campaign_visits as (
    select distinct cv.id,cv.amount,cv.payment_status,cv.paid_at,cv.occurred_at,cv.reversed_at
    from campaign_appointments ca
    join public.appointments a
      on a.business_id=ca.business_id and a.id=ca.appointment_id
    join public.customer_visits cv
      on cv.business_id=a.business_id and cv.source_appointment_id=a.id
  ),
  delivered_gifts as (
    select distinct cv.id
    from campaign_appointments ca
    join public.appointments a
      on a.business_id=ca.business_id and a.id=ca.appointment_id
    join public.customer_visits cv
      on cv.business_id=a.business_id and cv.source_appointment_id=a.id
    where cv.reversed_at is null
      and cv.payment_status='paid'
      and cv.paid_at is not null
      and (cv.paid_at at time zone v_timezone)::date between v_from and v_to
  ),
  reserved_gifts as (
    select distinct ca.appointment_id
    from campaign_appointments ca
    join public.appointments a
      on a.business_id=ca.business_id and a.id=ca.appointment_id
    where (a.starts_at at time zone v_timezone)::date between v_from and v_to
  ),
  customer_returns as (
    select distinct e.id
    from public.digital_envelopes e
    join public.appointments a
      on a.business_id=e.business_id and a.id=e.reserved_appointment_id
    join public.customer_visits cv
      on cv.business_id=a.business_id and cv.source_appointment_id=a.id
    where e.business_id=p_business_id
      and (p_campaign_id is null or e.campaign_id=p_campaign_id)
      and cv.reversed_at is null
      and (cv.occurred_at at time zone v_timezone)::date between v_from and v_to
  )
  select jsonb_build_object(
    'envelopes_total',(
      select count(*) from public.digital_envelopes e
      where e.business_id=p_business_id
        and (p_campaign_id is null or e.campaign_id=p_campaign_id)
        and (e.created_at at time zone v_timezone)::date between v_from and v_to
    ),
    'envelopes_opened',(
      select count(*) from public.digital_envelopes e
      where e.business_id=p_business_id
        and (p_campaign_id is null or e.campaign_id=p_campaign_id)
        and e.opened_at is not null
        and (e.opened_at at time zone v_timezone)::date between v_from and v_to
    ),
    'returns', (select count(*) from customer_returns),
    'vouchers_issued',(
      select count(*) from public.digital_friend_vouchers v
      where v.business_id=p_business_id
        and (p_campaign_id is null or v.campaign_id=p_campaign_id)
        and v.issued_at is not null
        and (v.issued_at at time zone v_timezone)::date between v_from and v_to
    ),
    'vouchers_used',(
      select count(*) from public.digital_friend_vouchers v
      where v.business_id=p_business_id
        and (p_campaign_id is null or v.campaign_id=p_campaign_id)
        and v.redeemed_at is not null
        and (v.redeemed_at at time zone v_timezone)::date between v_from and v_to
    ),
    'vouchers_expired',(
      select count(*) from public.digital_friend_vouchers v
      where v.business_id=p_business_id
        and (p_campaign_id is null or v.campaign_id=p_campaign_id)
        and v.expires_at is not null
        and (v.status='expired' or (v.status='issued' and v.expires_at<=now()))
        and (v.expires_at at time zone v_timezone)::date between v_from and v_to
    ),
    'new_friends_converted',(
      select count(*) from public.digital_friend_vouchers v
      where v.business_id=p_business_id
        and (p_campaign_id is null or v.campaign_id=p_campaign_id)
        and v.converted_new_customer
        and v.conversion_recorded_at is not null
        and (v.conversion_recorded_at at time zone v_timezone)::date between v_from and v_to
    ),
    'gifts_reserved',(select count(*) from reserved_gifts),
    'gifts_delivered',(select count(*) from delivered_gifts),
    'completed_visits',(
      select count(*) from campaign_visits cv
      where cv.reversed_at is null
        and (cv.occurred_at at time zone v_timezone)::date between v_from and v_to
    ),
    'paid_visits',(
      select count(*) from campaign_visits cv
      where cv.reversed_at is null and cv.payment_status='paid' and cv.paid_at is not null
        and (cv.occurred_at at time zone v_timezone)::date between v_from and v_to
    ),
    'pending_payment_visits',(
      select count(*) from campaign_visits cv
      where cv.reversed_at is null and cv.payment_status='pending'
        and (cv.occurred_at at time zone v_timezone)::date between v_from and v_to
    ),
    'paid_revenue',coalesce((
      select sum(cv.amount) from campaign_visits cv
      where cv.reversed_at is null and cv.payment_status='paid' and cv.paid_at is not null
        and (cv.paid_at at time zone v_timezone)::date between v_from and v_to
    ),0)
  ) into v_summary;

  return jsonb_build_object(
    'period',jsonb_build_object('from',v_from,'to',v_to,'timezone',v_timezone),
    'summary',v_summary
  );
end;
$$;

revoke all on function public.get_digital_envelope_campaign_results(uuid,uuid,date,date) from public,anon;
grant execute on function public.get_digital_envelope_campaign_results(uuid,uuid,date,date) to authenticated;
