-- Billing B5: cancellation without deleting payment history and scheduled plan changes.
alter table public.business_subscriptions
  add column cancel_at_period_end boolean not null default false,
  add column cancellation_scheduled_at timestamptz,
  add column pending_plan_code text references public.subscription_plans(code) on delete restrict,
  add column pending_plan_effective_at timestamptz;

alter table public.business_subscriptions
  add constraint business_subscriptions_pending_plan_consistency
  check (
    (pending_plan_code is null and pending_plan_effective_at is null)
    or (pending_plan_code is not null and pending_plan_effective_at is not null)
  );

comment on column public.business_subscriptions.cancel_at_period_end is
  'Recorrência suspensa no Asaas; acesso local permanece até current_period_ends_at.';
comment on column public.business_subscriptions.pending_plan_code is
  'Plano de downgrade agendado para a próxima renovação; plano atual e entitlements permanecem até então.';
comment on column public.business_subscriptions.cancellation_scheduled_at is
  'Momento em que o cancelamento foi solicitado pelo proprietário/administrador.';
