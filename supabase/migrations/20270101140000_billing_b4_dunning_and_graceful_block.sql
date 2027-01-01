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

-- Bloqueio de escrita premium no banco: o tenant sem assinatura registrada
-- permanece intocado; somente assinatura explicitamente past_due e fora da
-- tolerância é bloqueada. SELECTs e histórico não são afetados.
create or replace function private.business_billing_write_blocked(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_subscriptions s
    where s.business_id = target_business_id
      and s.status = 'past_due'
      and s.past_due_since is not null
      and s.past_due_since + make_interval(days => s.grace_period_days) <= now()
  );
$$;
revoke all on function private.business_billing_write_blocked(uuid) from public, anon, authenticated;

create or replace function private.enforce_appointment_billing_grace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_business_id uuid;
begin
  target_business_id := case when tg_op = 'DELETE' then old.business_id else new.business_id end;
  if private.business_billing_write_blocked(target_business_id) then
    raise exception 'business_subscription_grace_expired'
      using errcode = '42501',
        detail = 'A leitura permanece disponível; operações premium de escrita aguardam a regularização.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.enforce_appointment_billing_grace() from public, anon, authenticated;

drop trigger if exists appointments_billing_grace_guard on public.appointments;
create trigger appointments_billing_grace_guard
  before insert or update or delete on public.appointments
  for each row execute function private.enforce_appointment_billing_grace();

comment on function private.business_billing_write_blocked(uuid) is
  'Retorna true somente para assinatura explicitamente past_due após o fim da tolerância; tenant sem assinatura não é bloqueado.';

-- Outras operações premium persistidas também respeitam o mesmo bloqueio.
drop trigger if exists walk_in_queue_billing_grace_guard on public.walk_in_queue;
create trigger walk_in_queue_billing_grace_guard
  before insert or update or delete on public.walk_in_queue
  for each row execute function private.enforce_appointment_billing_grace();

drop trigger if exists appointment_reminder_queue_billing_grace_guard on public.appointment_reminder_queue;
create trigger appointment_reminder_queue_billing_grace_guard
  before insert or update or delete on public.appointment_reminder_queue
  for each row execute function private.enforce_appointment_billing_grace();
