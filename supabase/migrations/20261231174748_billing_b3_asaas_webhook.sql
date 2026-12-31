-- ZORVIA Billing B3 — idempotent Asaas webhook inbox and service-role path.
create table public.billing_webhook_events (
  event_id text primary key check (char_length(event_id) between 1 and 200),
  event_type text not null check (char_length(event_type) between 1 and 100),
  business_id uuid references public.businesses(id) on delete restrict,
  checkout_session_id uuid references public.billing_checkout_sessions(id) on delete restrict,
  provider_object_id text,
  processing_status text not null default 'processing'
    check (processing_status in ('processing','processed','ignored','failed')),
  error_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.billing_checkout_sessions
  drop constraint billing_checkout_sessions_status_check;
alter table public.billing_checkout_sessions
  add constraint billing_checkout_sessions_status_check
  check (status = any (array['creating','pending','paid','canceled','expired','failed','refunded']::text[]));

create index billing_webhook_events_business_history_idx
  on public.billing_webhook_events (business_id, received_at desc);
create index billing_webhook_events_session_idx
  on public.billing_webhook_events (checkout_session_id)
  where checkout_session_id is not null;
create trigger billing_webhook_events_set_updated_at
  before update on public.billing_webhook_events
  for each row execute function private.set_updated_at();

alter table public.billing_webhook_events enable row level security;
revoke all on table public.billing_webhook_events from anon, authenticated;
grant select, insert, update on table public.billing_webhook_events to service_role;

-- Full least-privilege audit for the B2/B3 server-side billing path.
-- Checkout reads these tables and writes sessions; webhook reads/writes sessions
-- and creates/updates subscriptions. No service-role DELETE is required.
grant select on table public.business_members, public.subscription_plans, public.businesses to service_role;
grant select, insert, update on table public.billing_checkout_sessions to service_role;
grant select, insert, update on table public.business_subscriptions to service_role;

comment on table public.billing_webhook_events is
  'Inbox idempotente de eventos Asaas. Armazena somente metadados operacionais, nunca payload bruto, token ou dados do pagador.';
