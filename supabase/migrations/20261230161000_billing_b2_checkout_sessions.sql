-- ZORVIA Billing B2 — sessões de checkout. A sessão não confirma pagamento.
create table public.billing_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  plan_code text not null references public.subscription_plans(code) on delete restrict,
  provider text not null default 'asaas' check (provider = 'asaas'),
  payment_method text not null check (payment_method in ('credit_card','boleto_pix')),
  status text not null default 'creating' check (status in ('creating','pending','paid','canceled','expired','failed')),
  amount_cents integer not null check (amount_cents > 0),
  external_reference text not null unique,
  provider_checkout_id text,
  provider_customer_id text,
  provider_subscription_id text,
  provider_payment_id text,
  checkout_url text,
  expires_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index billing_checkout_sessions_business_history_idx on public.billing_checkout_sessions (business_id,created_at desc);
create unique index billing_checkout_sessions_provider_checkout_uidx on public.billing_checkout_sessions (provider,provider_checkout_id) where provider_checkout_id is not null;
create unique index billing_checkout_sessions_provider_subscription_uidx on public.billing_checkout_sessions (provider,provider_subscription_id) where provider_subscription_id is not null;
create unique index billing_checkout_sessions_provider_payment_uidx on public.billing_checkout_sessions (provider,provider_payment_id) where provider_payment_id is not null;
create unique index billing_checkout_sessions_one_open_per_business on public.billing_checkout_sessions (business_id) where status in ('creating','pending');
create trigger billing_checkout_sessions_set_updated_at before update on public.billing_checkout_sessions for each row execute function private.set_updated_at();
alter table public.billing_checkout_sessions enable row level security;
create policy billing_checkout_sessions_select_owner_admin on public.billing_checkout_sessions for select to authenticated using (private.has_business_role(business_id,array['owner','admin']));
revoke all on table public.billing_checkout_sessions from anon,authenticated;
grant select on table public.billing_checkout_sessions to authenticated;
comment on table public.billing_checkout_sessions is 'Sessões de checkout Asaas por estabelecimento. Callback não confirma pagamento; B3 sincronizará por webhook.';
