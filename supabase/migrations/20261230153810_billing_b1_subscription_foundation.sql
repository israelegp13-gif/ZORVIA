-- ZORVIA — Billing B1: catálogo, assinatura por estabelecimento e entitlements.
-- Somente fundação. Nenhum gateway, checkout, cobrança ou dado de produção.

create table public.subscription_plans (
  code text primary key check (code in ('essencial','profissional','premium')),
  name text not null check (char_length(trim(name)) between 2 and 40),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  billing_interval text not null default 'month' check (billing_interval = 'month'),
  trial_days smallint not null default 14 check (trial_days between 0 and 30),
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscription_plans_set_updated_at
  before update on public.subscription_plans
  for each row execute function private.set_updated_at();

insert into public.subscription_plans
  (code,name,amount_cents,currency,billing_interval,trial_days,features,sort_order)
values
  ('essencial','Essencial',4990,'BRL','month',14,
   '{"loyalty":true,"appointments":false,"public_qr":false,"whatsapp_reminders":false,"reactivation":false}'::jsonb,10),
  ('profissional','Profissional',9990,'BRL','month',14,
   '{"loyalty":true,"appointments":true,"public_qr":true,"whatsapp_reminders":false,"reactivation":false}'::jsonb,20),
  ('premium','Premium',14990,'BRL','month',14,
   '{"loyalty":true,"appointments":true,"public_qr":true,"whatsapp_reminders":true,"reactivation":true}'::jsonb,30);

create table public.business_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  plan_code text not null references public.subscription_plans(code) on delete restrict,
  status text not null default 'trial'
    check (status in ('trial','active','past_due','canceled')),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  billing_interval text not null default 'month' check (billing_interval = 'month'),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_starts_at timestamptz not null,
  current_period_ends_at timestamptz not null,
  past_due_since timestamptz,
  canceled_at timestamptz,
  provider text check (provider is null or provider in ('asaas','mercadopago','stripe')),
  provider_customer_id text,
  provider_subscription_id text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id,id),
  constraint business_subscriptions_period_check
    check (current_period_ends_at > current_period_starts_at),
  constraint business_subscriptions_trial_check
    check (
      (trial_started_at is null and trial_ends_at is null)
      or (trial_started_at is not null and trial_ends_at > trial_started_at)
    ),
  constraint business_subscriptions_trial_state_check
    check (status <> 'trial' or (trial_started_at is not null and trial_ends_at is not null)),
  constraint business_subscriptions_past_due_check
    check (status <> 'past_due' or past_due_since is not null),
  constraint business_subscriptions_canceled_check
    check (status <> 'canceled' or canceled_at is not null)
);

create index business_subscriptions_business_history_idx
  on public.business_subscriptions (business_id, created_at desc);
create unique index business_subscriptions_one_current_per_business
  on public.business_subscriptions (business_id)
  where status in ('trial','active','past_due');
create unique index business_subscriptions_one_trial_claim_per_business
  on public.business_subscriptions (business_id)
  where trial_started_at is not null;
create unique index business_subscriptions_provider_subscription_uidx
  on public.business_subscriptions (provider,provider_subscription_id)
  where provider is not null and provider_subscription_id is not null;

create trigger business_subscriptions_set_updated_at
  before update on public.business_subscriptions
  for each row execute function private.set_updated_at();

alter table public.subscription_plans enable row level security;
alter table public.business_subscriptions enable row level security;

create policy subscription_plans_select_authenticated
  on public.subscription_plans for select to authenticated
  using (is_active);

create policy business_subscriptions_select_owner_admin
  on public.business_subscriptions for select to authenticated
  using (private.has_business_role(business_id,array['owner','admin']));

revoke all on table public.subscription_plans, public.business_subscriptions from anon, authenticated;
grant select on table public.subscription_plans, public.business_subscriptions to authenticated;

-- Não há escrita direta via Data API: trials e futuras transições passam por funções server-side.
create or replace function private.business_has_feature(
  target_business_id uuid,
  target_feature text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_subscriptions s
    join public.subscription_plans p on p.code = s.plan_code
    where s.business_id = target_business_id
      and p.is_active
      and (
        (s.status = 'trial' and s.trial_ends_at > now())
        or
        (s.status = 'active' and s.current_period_ends_at > now())
      )
      and p.features -> target_feature = 'true'::jsonb
  );
$$;
revoke all on function private.business_has_feature(uuid,text) from public, anon, authenticated;

create or replace function private.require_business_feature(
  target_business_id uuid,
  target_feature text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not private.is_business_member(target_business_id) then
    raise exception 'business_membership_required' using errcode = '42501';
  end if;

  if not private.business_has_feature(target_business_id,target_feature) then
    raise exception 'business_feature_not_in_plan' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_business_feature(uuid,text) from public, anon, authenticated;

create or replace function public.business_feature_enabled(
  target_business_id uuid,
  target_feature text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not private.is_business_member(target_business_id) then
    raise exception 'business_membership_required' using errcode = '42501';
  end if;
  return private.business_has_feature(target_business_id,target_feature);
end;
$$;
revoke all on function public.business_feature_enabled(uuid,text) from public, anon, authenticated;
grant execute on function public.business_feature_enabled(uuid,text) to authenticated;

create or replace function public.start_business_trial(
  target_business_id uuid,
  target_plan_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_plan public.subscription_plans%rowtype;
  new_subscription_id uuid;
  trial_start timestamptz := now();
begin
  if auth.uid() is null
     or not private.has_business_role(target_business_id,array['owner']) then
    raise exception 'business_owner_required' using errcode = '42501';
  end if;

  select * into selected_plan
  from public.subscription_plans
  where code = target_plan_code and is_active;

  if not found then
    raise exception 'subscription_plan_unavailable' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.business_subscriptions
    where business_id = target_business_id
      and (status in ('trial','active','past_due') or trial_started_at is not null)
  ) then
    raise exception 'business_trial_already_used_or_subscription_exists' using errcode = 'P0001';
  end if;

  insert into public.business_subscriptions (
    business_id,plan_code,status,amount_cents,currency,billing_interval,
    trial_started_at,trial_ends_at,current_period_starts_at,current_period_ends_at,
    created_by
  ) values (
    target_business_id,selected_plan.code,'trial',selected_plan.amount_cents,
    selected_plan.currency,selected_plan.billing_interval,
    trial_start,trial_start + make_interval(days => selected_plan.trial_days),
    trial_start,trial_start + make_interval(days => selected_plan.trial_days),
    auth.uid()
  )
  returning id into new_subscription_id;

  return new_subscription_id;
end;
$$;
revoke all on function public.start_business_trial(uuid,text) from public, anon, authenticated;
grant execute on function public.start_business_trial(uuid,text) to authenticated;

comment on table public.subscription_plans is
  'Catálogo oficial de planos ZORVIA. Valores em centavos; entitlements são avaliados no servidor.';
comment on table public.business_subscriptions is
  'Assinaturas por estabelecimento com snapshot de preço, período e estado local. Não contém dados de cartão.';
comment on function private.business_has_feature(uuid,text) is
  'Predicado interno de entitlement: apenas trial vigente ou assinatura ativa no período concedem recursos.';
comment on function private.require_business_feature(uuid,text) is
  'Guard server-side para funções transacionais: exige associação ao tenant e entitlement ativo.';
comment on function public.start_business_trial(uuid,text) is
  'Inicia uma única avaliação de 14 dias sem cartão por estabelecimento, mediante owner autenticado.';
