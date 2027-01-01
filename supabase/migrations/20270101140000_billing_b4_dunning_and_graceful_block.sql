-- ZORVIA Billing B4 — inadimplência com tolerância e bloqueio gracioso.
-- Acesso premium continua disponível durante a janela configurável; após ela,
-- os guards server-side existentes passam a negar escritas premium sem apagar dados.

alter table public.business_subscriptions
  add column grace_period_days smallint not null default 7
  check (grace_period_days between 1 and 30);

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
        or
        (s.status = 'past_due'
          and s.past_due_since is not null
          and s.past_due_since + make_interval(days => s.grace_period_days) > now())
      )
      and p.features -> target_feature = 'true'::jsonb
  );
$$;

comment on column public.business_subscriptions.grace_period_days is
  'Tolerância em dias corridos após past_due_since. Padrão 7; configurável por assinatura entre 1 e 30 dias.';
comment on function private.business_has_feature(uuid,text) is
  'Entitlement server-side: trial/active vigentes ou past_due dentro da tolerância configurada; após o prazo, premium é pausado sem apagar dados.';

-- Reutiliza a inbox interna existente, sem expor eventos de billing a outros tenants.
alter table public.internal_notifications
  drop constraint if exists internal_notifications_event_type_check;
alter table public.internal_notifications
  add constraint internal_notifications_event_type_check
  check (event_type = any (array[
    'new_appointment','appointment_cancelled','appointment_rescheduled',
    'appointment_check_in','queue_check_in',
    'billing_past_due','billing_recovered'
  ]::text[]));

alter table public.internal_notifications
  drop constraint if exists internal_notifications_entity_type_check;
alter table public.internal_notifications
  add constraint internal_notifications_entity_type_check
  check (entity_type = any (array['appointment','walk_in_queue','subscription']::text[]));

grant select, insert, update on table public.internal_notifications to service_role;
