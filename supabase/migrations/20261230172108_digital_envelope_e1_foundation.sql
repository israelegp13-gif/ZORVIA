-- ZORVIA — Laço Digital (nome provisório) — E1 foundation
-- Campaigns, sealed envelopes, single-use friend vouchers, server limits and RLS.
-- No existing tenant data is backfilled and no campaign/envelope is created.

alter table public.subscription_plans
  add column limits jsonb not null default '{}'::jsonb,
  add constraint subscription_plans_limits_object_check
    check (jsonb_typeof(limits) = 'object');

update public.subscription_plans
set features = jsonb_set(features, '{digital_envelopes}', 'false'::jsonb, true),
    limits = '{"digital_envelope_campaigns_per_month":0,"digital_envelopes_per_month":0}'::jsonb
where code = 'essencial';

update public.subscription_plans
set features = jsonb_set(features, '{digital_envelopes}', 'true'::jsonb, true),
    limits = '{"digital_envelope_campaigns_per_month":1,"digital_envelopes_per_month":100}'::jsonb
where code = 'profissional';

update public.subscription_plans
set features = jsonb_set(features, '{digital_envelopes}', 'true'::jsonb, true),
    limits = '{"digital_envelope_campaigns_per_month":5,"digital_envelopes_per_month":500}'::jsonb
where code = 'premium';

create table public.digital_envelope_campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  starts_on date not null,
  ends_on date not null,
  quantity_total integer not null check (quantity_total between 1 and 10000),
  customer_gift text not null check (
    char_length(btrim(customer_gift)) between 2 and 160
    and customer_gift !~* '(desconto|cupom|abatimento|[0-9]+[[:space:]]*%|r[[:space:]]*\$)'
  ),
  friend_gift text not null check (
    char_length(btrim(friend_gift)) between 2 and 160
    and friend_gift !~* '(desconto|cupom|abatimento|[0-9]+[[:space:]]*%|r[[:space:]]*\$)'
  ),
  status text not null default 'draft'
    check (status in ('draft','scheduled','active','paused','ended','canceled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  activated_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_on <= ends_on),
  unique (business_id,id)
);
comment on table public.digital_envelope_campaigns is
  'Campanhas Laço Digital. Mimos são descrições de benefícios adicionais; não representam desconto ou abatimento.';

create table public.digital_envelope_campaign_services (
  business_id uuid not null,
  campaign_id uuid not null,
  service_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (business_id,campaign_id,service_id),
  foreign key (business_id,campaign_id)
    references public.digital_envelope_campaigns(business_id,id) on delete cascade,
  foreign key (business_id,service_id)
    references public.services(business_id,id) on delete restrict
);
comment on table public.digital_envelope_campaign_services is
  'Serviços ativos e pagos que qualificam para os mimos da campanha; preço é sempre cobrado integralmente.';

create table public.digital_envelopes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  campaign_id uuid not null,
  envelope_number integer not null check (envelope_number > 0),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'sealed'
    check (status in ('sealed','opened','reserved','redeemed','expired','revoked')),
  claimed_customer_id uuid,
  claimed_at timestamptz,
  reserved_appointment_id uuid,
  redeemed_visit_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id,id),
  unique (business_id,campaign_id,envelope_number),
  foreign key (business_id,campaign_id)
    references public.digital_envelope_campaigns(business_id,id) on delete restrict,
  foreign key (business_id,claimed_customer_id)
    references public.customers(business_id,id) on delete restrict,
  foreign key (business_id,reserved_appointment_id)
    references public.appointments(business_id,id) on delete restrict,
  foreign key (business_id,redeemed_visit_id)
    references public.customer_visits(business_id,id) on delete restrict
);
comment on table public.digital_envelopes is
  'Envelopes individuais. Somente hash SHA-256 do QR é armazenado; token puro é retornado uma única vez na emissão/rotação.';

create unique index digital_envelopes_one_claim_per_customer_campaign_uidx
  on public.digital_envelopes(business_id,campaign_id,claimed_customer_id)
  where claimed_customer_id is not null;
create unique index digital_envelopes_reserved_appointment_uidx
  on public.digital_envelopes(business_id,reserved_appointment_id)
  where reserved_appointment_id is not null;
create unique index digital_envelopes_redeemed_visit_uidx
  on public.digital_envelopes(business_id,redeemed_visit_id)
  where redeemed_visit_id is not null;

create table public.digital_friend_vouchers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  campaign_id uuid not null,
  envelope_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'reserved'
    check (status in ('reserved','issued','redeemed','expired','revoked')),
  expires_at timestamptz,
  referred_customer_id uuid,
  reserved_appointment_id uuid,
  redeemed_visit_id uuid,
  issued_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id,id),
  unique (business_id,envelope_id),
  foreign key (business_id,campaign_id)
    references public.digital_envelope_campaigns(business_id,id) on delete restrict,
  foreign key (business_id,envelope_id)
    references public.digital_envelopes(business_id,id) on delete restrict,
  foreign key (business_id,referred_customer_id)
    references public.customers(business_id,id) on delete restrict,
  foreign key (business_id,reserved_appointment_id)
    references public.appointments(business_id,id) on delete restrict,
  foreign key (business_id,redeemed_visit_id)
    references public.customer_visits(business_id,id) on delete restrict
);
comment on table public.digital_friend_vouchers is
  'Vale individual de amiga, um por envelope e uso único. Token armazenado somente como hash; o token público será emitido/rotacionado na E3.';

create unique index digital_friend_vouchers_one_customer_per_campaign_uidx
  on public.digital_friend_vouchers(business_id,campaign_id,referred_customer_id)
  where referred_customer_id is not null;
create unique index digital_friend_vouchers_reserved_appointment_uidx
  on public.digital_friend_vouchers(business_id,reserved_appointment_id)
  where reserved_appointment_id is not null;
create unique index digital_friend_vouchers_redeemed_visit_uidx
  on public.digital_friend_vouchers(business_id,redeemed_visit_id)
  where redeemed_visit_id is not null;

create trigger digital_envelope_campaigns_set_updated_at
  before update on public.digital_envelope_campaigns
  for each row execute function private.set_updated_at();
create trigger digital_envelopes_set_updated_at
  before update on public.digital_envelopes
  for each row execute function private.set_updated_at();
create trigger digital_friend_vouchers_set_updated_at
  before update on public.digital_friend_vouchers
  for each row execute function private.set_updated_at();

alter table public.digital_envelope_campaigns enable row level security;
alter table public.digital_envelope_campaign_services enable row level security;
alter table public.digital_envelopes enable row level security;
alter table public.digital_friend_vouchers enable row level security;

create policy digital_envelope_campaigns_read_managers
  on public.digital_envelope_campaigns for select to authenticated
  using (private.has_business_role(business_id,array['owner','admin','manager']));

revoke all on table public.digital_envelope_campaigns,
  public.digital_envelope_campaign_services,
  public.digital_envelopes,
  public.digital_friend_vouchers
from anon, authenticated;
grant select on table public.digital_envelope_campaigns to authenticated;

create or replace function public.create_digital_envelope_campaign(
  target_business_id uuid,
  target_name text,
  target_starts_on date,
  target_ends_on date,
  target_quantity integer,
  target_customer_gift text,
  target_friend_gift text,
  target_service_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_campaign_id uuid;
  v_invalid_services integer;
begin
  if v_actor is null or not private.has_business_role(target_business_id,array['owner','admin']) then
    raise exception 'digital_envelope_owner_required' using errcode = '42501';
  end if;
  if target_name is null or char_length(btrim(target_name)) not between 3 and 80
     or target_starts_on is null or target_ends_on is null or target_starts_on > target_ends_on
     or target_quantity is null or target_quantity not between 1 and 10000
     or target_customer_gift is null or char_length(btrim(target_customer_gift)) not between 2 and 160
     or target_friend_gift is null or char_length(btrim(target_friend_gift)) not between 2 and 160
     or target_customer_gift ~* '(desconto|cupom|abatimento|[0-9]+[[:space:]]*%|r[[:space:]]*\$)'
     or target_friend_gift ~* '(desconto|cupom|abatimento|[0-9]+[[:space:]]*%|r[[:space:]]*\$)' then
    raise exception 'invalid_digital_envelope_campaign';
  end if;
  if coalesce(cardinality(target_service_ids),0) = 0 then
    raise exception 'paid_service_required';
  end if;

  select count(*) into v_invalid_services
  from (select distinct unnest(target_service_ids) as service_id) requested
  left join public.services s
    on s.business_id = target_business_id and s.id = requested.service_id
  where s.id is null or not s.is_active or s.price <= 0;
  if v_invalid_services > 0 then
    raise exception 'active_paid_services_required';
  end if;

  insert into public.digital_envelope_campaigns(
    business_id,name,starts_on,ends_on,quantity_total,customer_gift,friend_gift,created_by
  ) values (
    target_business_id,btrim(target_name),target_starts_on,target_ends_on,target_quantity,
    btrim(target_customer_gift),btrim(target_friend_gift),v_actor
  ) returning id into v_campaign_id;

  insert into public.digital_envelope_campaign_services(business_id,campaign_id,service_id)
  select target_business_id,v_campaign_id,requested.service_id
  from (select distinct unnest(target_service_ids) as service_id) requested;

  insert into public.audit_events(business_id,actor_user_id,action,entity_type,entity_id,metadata)
  values (target_business_id,v_actor,'digital_envelope_campaign_created','digital_envelope_campaign',v_campaign_id,
    jsonb_build_object('quantity',target_quantity,'service_count',(select count(*) from public.digital_envelope_campaign_services where campaign_id=v_campaign_id and business_id=target_business_id)));

  return v_campaign_id;
end;
$$;

create or replace function public.activate_digital_envelope_campaign(target_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_campaign public.digital_envelope_campaigns%rowtype;
  v_limits jsonb;
  v_campaign_limit integer;
  v_envelope_limit integer;
  v_month date;
  v_month_end date;
  v_existing_campaigns integer;
  v_existing_envelopes integer;
  v_token text;
  v_placeholder text;
  v_envelope_id uuid;
  v_envelopes jsonb := '[]'::jsonb;
  v_status text;
begin
  select * into v_campaign
  from public.digital_envelope_campaigns
  where id = target_campaign_id
  for update;
  if not found then raise exception 'digital_envelope_campaign_not_found'; end if;
  if v_actor is null or not private.has_business_role(v_campaign.business_id,array['owner','admin']) then
    raise exception 'digital_envelope_owner_required' using errcode = '42501';
  end if;
  if v_campaign.status <> 'draft' then
    raise exception 'digital_envelope_campaign_not_draft';
  end if;
  if v_campaign.ends_on < current_date then
    raise exception 'digital_envelope_campaign_period_expired';
  end if;
  if not private.business_has_feature(v_campaign.business_id,'digital_envelopes')
     or not private.business_has_feature(v_campaign.business_id,'appointments')
     or not private.business_has_feature(v_campaign.business_id,'public_qr') then
    raise exception 'digital_envelope_plan_required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_campaign.business_id::text,0));

  select p.limits into v_limits
  from public.business_subscriptions s
  join public.subscription_plans p on p.code=s.plan_code
  where s.business_id=v_campaign.business_id
    and p.is_active
    and ((s.status='trial' and s.trial_ends_at > now())
      or (s.status='active' and s.current_period_ends_at > now()))
  order by s.created_at desc
  limit 1;
  if v_limits is null then raise exception 'digital_envelope_subscription_required'; end if;
  v_campaign_limit := coalesce((v_limits->>'digital_envelope_campaigns_per_month')::integer,0);
  v_envelope_limit := coalesce((v_limits->>'digital_envelopes_per_month')::integer,0);
  if v_campaign_limit <= 0 or v_envelope_limit <= 0 then
    raise exception 'digital_envelope_plan_limit_reached';
  end if;

  if not exists (
    select 1 from public.digital_envelope_campaign_services cs
    join public.services s on s.business_id=cs.business_id and s.id=cs.service_id
    where cs.business_id=v_campaign.business_id and cs.campaign_id=v_campaign.id
      and s.is_active and s.price > 0
  ) or exists (
    select 1 from public.digital_envelope_campaign_services cs
    join public.services s on s.business_id=cs.business_id and s.id=cs.service_id
    where cs.business_id=v_campaign.business_id and cs.campaign_id=v_campaign.id
      and (not s.is_active or s.price <= 0)
  ) then
    raise exception 'active_paid_services_required';
  end if;

  for v_month in
    select generate_series(
      date_trunc('month',v_campaign.starts_on::timestamp),
      date_trunc('month',v_campaign.ends_on::timestamp),
      interval '1 month'
    )::date
  loop
    v_month_end := (v_month + interval '1 month')::date - 1;
    select count(*)::integer,coalesce(sum(c.quantity_total),0)::integer
      into v_existing_campaigns,v_existing_envelopes
    from public.digital_envelope_campaigns c
    where c.business_id=v_campaign.business_id
      and c.id<>v_campaign.id
      and c.status in ('active','scheduled','paused')
      and c.starts_on<=v_month_end and c.ends_on>=v_month;
    if v_existing_campaigns + 1 > v_campaign_limit
       or v_existing_envelopes + v_campaign.quantity_total > v_envelope_limit then
      raise exception 'digital_envelope_plan_limit_reached';
    end if;
  end loop;

  for i in 1..v_campaign.quantity_total loop
    v_token := encode(extensions.gen_random_bytes(32),'hex');
    insert into public.digital_envelopes(business_id,campaign_id,envelope_number,token_hash)
    values (v_campaign.business_id,v_campaign.id,i,encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'))
    returning id into v_envelope_id;

    v_placeholder := encode(extensions.gen_random_bytes(32),'hex');
    insert into public.digital_friend_vouchers(business_id,campaign_id,envelope_id,token_hash)
    values (v_campaign.business_id,v_campaign.id,v_envelope_id,encode(extensions.digest(convert_to(v_placeholder,'UTF8'),'sha256'),'hex'));

    v_envelopes := v_envelopes || jsonb_build_array(jsonb_build_object('id',v_envelope_id,'token',v_token,'number',i));
  end loop;

  v_status := case when v_campaign.starts_on > current_date then 'scheduled' else 'active' end;
  update public.digital_envelope_campaigns
  set status=v_status,activated_at=now()
  where id=v_campaign.id;

  insert into public.audit_events(business_id,actor_user_id,action,entity_type,entity_id,metadata)
  values (v_campaign.business_id,v_actor,'digital_envelope_campaign_activated','digital_envelope_campaign',v_campaign.id,
    jsonb_build_object('status',v_status,'quantity',v_campaign.quantity_total,'period_start',v_campaign.starts_on,'period_end',v_campaign.ends_on));

  return jsonb_build_object('campaignId',v_campaign.id,'status',v_status,'envelopes',v_envelopes);
end;
$$;

create or replace function public.rotate_digital_envelope_token(target_envelope_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_envelope public.digital_envelopes%rowtype;
  v_token text;
begin
  select * into v_envelope
  from public.digital_envelopes
  where id=target_envelope_id
  for update;
  if not found then raise exception 'digital_envelope_not_found'; end if;
  if v_actor is null or not private.has_business_role(v_envelope.business_id,array['owner','admin']) then
    raise exception 'digital_envelope_owner_required' using errcode = '42501';
  end if;
  if v_envelope.status <> 'sealed' or v_envelope.claimed_customer_id is not null then
    raise exception 'digital_envelope_token_rotation_not_allowed';
  end if;
  v_token := encode(extensions.gen_random_bytes(32),'hex');
  update public.digital_envelopes
  set token_hash=encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex')
  where id=v_envelope.id;
  insert into public.audit_events(business_id,actor_user_id,action,entity_type,entity_id,metadata)
  values (v_envelope.business_id,v_actor,'digital_envelope_token_rotated','digital_envelope',v_envelope.id,'{}'::jsonb);
  return v_token;
end;
$$;

revoke all on function public.create_digital_envelope_campaign(uuid,text,date,date,integer,text,text,uuid[]) from public,anon,authenticated;
revoke all on function public.activate_digital_envelope_campaign(uuid) from public,anon,authenticated;
revoke all on function public.rotate_digital_envelope_token(uuid) from public,anon,authenticated;
grant execute on function public.create_digital_envelope_campaign(uuid,text,date,date,integer,text,text,uuid[]) to authenticated;
grant execute on function public.activate_digital_envelope_campaign(uuid) to authenticated;
grant execute on function public.rotate_digital_envelope_token(uuid) to authenticated;

comment on function public.create_digital_envelope_campaign(uuid,text,date,date,integer,text,text,uuid[]) is
  'Cria campanha em rascunho e associa somente serviços ativos e pagos; exige owner/admin e registra auditoria.';
comment on function public.activate_digital_envelope_campaign(uuid) is
  'Ativa campanha após verificar assinatura, entitlements, limites mensais e serviços pagos; emite QR tokens uma única vez e persiste apenas SHA-256.';
comment on function public.rotate_digital_envelope_token(uuid) is
  'Rotaciona token de envelope ainda lacrado, retorna o segredo uma única vez e persiste somente SHA-256.';
