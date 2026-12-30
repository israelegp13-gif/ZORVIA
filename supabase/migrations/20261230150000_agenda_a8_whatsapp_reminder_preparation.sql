-- ZORVIA A8 — preparação de lembretes WhatsApp, sem provedor e sem envio.
-- Consentimento específico, fila agendada e templates. Nenhum job/HTTP/integração de envio é criado.

alter table public.appointments
  add column whatsapp_reminder_consent_at timestamptz,
  add column whatsapp_reminder_consent_version text,
  add constraint appointments_whatsapp_reminder_consent_pair_check
    check ((whatsapp_reminder_consent_at is null) = (whatsapp_reminder_consent_version is null));

alter table public.customer_privacy_events
  drop constraint customer_privacy_events_purpose_check;
alter table public.customer_privacy_events
  add constraint customer_privacy_events_purpose_check
  check (purpose in ('appointment_data','loyalty_program','marketing_contact','whatsapp_reminders'));

create table public.whatsapp_reminder_templates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  template_key text not null check (template_key in ('appointment_24h','appointment_2h')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
);
create unique index whatsapp_reminder_templates_system_key_uidx
  on public.whatsapp_reminder_templates(template_key) where business_id is null;
create unique index whatsapp_reminder_templates_business_key_uidx
  on public.whatsapp_reminder_templates(business_id, template_key) where business_id is not null;

insert into public.whatsapp_reminder_templates(business_id,template_key,name,body)
values
  (null,'appointment_24h','Lembrete de horário — 24 horas',
   'Olá, {{customer_name}}! Este é um lembrete do seu horário amanhã, {{appointment_date}}, às {{appointment_time}}, no {{business_name}}. Se precisar alterar, fale diretamente com o estabelecimento.'),
  (null,'appointment_2h','Lembrete de horário — 2 horas',
   'Olá, {{customer_name}}! Seu horário no {{business_name}} está previsto para hoje às {{appointment_time}}. Até breve!')
on conflict do nothing;

create table public.appointment_reminder_queue (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid not null,
  customer_id uuid not null,
  template_id uuid not null references public.whatsapp_reminder_templates(id) on delete restrict,
  reminder_kind text not null check (reminder_kind in ('appointment_24h','appointment_2h')),
  scheduled_for timestamptz not null,
  send_window_starts_at timestamptz not null,
  send_window_ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  consent_at timestamptz not null,
  consent_version text not null,
  template_body_snapshot text not null check (char_length(template_body_snapshot) between 1 and 1000),
  cancelled_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or cancellation_reason in (
    'appointment_rescheduled','appointment_cancelled','appointment_completed',
    'appointment_no_show','consent_withdrawn','appointment_changed'
  )),
  created_at timestamptz not null default now(),
  constraint appointment_reminder_queue_appointment_business_fk
    foreign key (business_id, appointment_id)
    references public.appointments(business_id,id) on delete cascade,
  constraint appointment_reminder_queue_customer_business_fk
    foreign key (business_id, customer_id)
    references public.customers(business_id,id) on delete restrict,
  constraint appointment_reminder_queue_window_check
    check (send_window_ends_at > send_window_starts_at
      and scheduled_for >= send_window_starts_at
      and scheduled_for < send_window_ends_at),
  constraint appointment_reminder_queue_cancel_state_check
    check ((status = 'scheduled' and cancelled_at is null and cancellation_reason is null)
      or (status = 'cancelled' and cancelled_at is not null and cancellation_reason is not null))
);
create index appointment_reminder_queue_due_idx
  on public.appointment_reminder_queue(scheduled_for)
  where status = 'scheduled';
create index appointment_reminder_queue_business_idx
  on public.appointment_reminder_queue(business_id,scheduled_for desc);
create unique index appointment_reminder_queue_generation_uidx
  on public.appointment_reminder_queue(business_id,appointment_id,reminder_kind,scheduled_for);

alter table public.whatsapp_reminder_templates enable row level security;
alter table public.appointment_reminder_queue enable row level security;
revoke all on public.whatsapp_reminder_templates from anon,authenticated;
revoke all on public.appointment_reminder_queue from anon,authenticated;
grant select,insert,update,delete on public.whatsapp_reminder_templates to authenticated;
grant select on public.appointment_reminder_queue to authenticated;

create policy whatsapp_reminder_templates_read
  on public.whatsapp_reminder_templates for select to authenticated
  using (
    business_id is null
    or private.has_business_role(business_id,array['owner','admin','manager']::text[])
  );
create policy whatsapp_reminder_templates_insert
  on public.whatsapp_reminder_templates for insert to authenticated
  with check (
    business_id is not null
    and private.has_business_role(business_id,array['owner','admin']::text[])
  );
create policy whatsapp_reminder_templates_update
  on public.whatsapp_reminder_templates for update to authenticated
  using (
    business_id is not null
    and private.has_business_role(business_id,array['owner','admin']::text[])
  )
  with check (
    business_id is not null
    and private.has_business_role(business_id,array['owner','admin']::text[])
  );
create policy whatsapp_reminder_templates_delete
  on public.whatsapp_reminder_templates for delete to authenticated
  using (
    business_id is not null
    and private.has_business_role(business_id,array['owner','admin']::text[])
  );
create policy appointment_reminder_queue_read
  on public.appointment_reminder_queue for select to authenticated
  using (private.has_business_role(business_id,array['owner','admin','manager']::text[]));

create or replace function private.queue_appointment_reminder(p_appointment_id uuid,p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_timezone text;
  v_kind text;
  v_target timestamptz;
  v_local_target timestamp;
  v_scheduled_for timestamptz;
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_template public.whatsapp_reminder_templates%rowtype;
begin
  select a.* into v_appointment
  from public.appointments a
  where a.id=p_appointment_id and a.business_id=p_business_id;
  if not found
     or v_appointment.status <> 'confirmed'
     or v_appointment.whatsapp_reminder_consent_at is null
     or v_appointment.whatsapp_reminder_consent_version is null
     or not exists (
       select 1 from public.customer_privacy_events e
       where e.business_id=p_business_id and e.appointment_id=v_appointment.id
         and e.purpose='whatsapp_reminders' and e.decision='accepted'
         and e.notice_version=v_appointment.whatsapp_reminder_consent_version
     ) then
    return;
  end if;

  select case when exists (
    select 1 from pg_catalog.pg_timezone_names z where z.name=b.timezone
  ) then b.timezone else 'America/Sao_Paulo' end
  into v_timezone
  from public.businesses b where b.id=p_business_id;
  if v_timezone is null then return; end if;

  if v_appointment.starts_at >= now() + interval '26 hours' then
    v_kind := 'appointment_24h';
    v_target := v_appointment.starts_at - interval '24 hours';
  elsif v_appointment.starts_at >= now() + interval '3 hours' then
    v_kind := 'appointment_2h';
    v_target := v_appointment.starts_at - interval '2 hours';
  else
    return;
  end if;

  select t.* into v_template
  from public.whatsapp_reminder_templates t
  where t.template_key=v_kind and t.is_active
    and (t.business_id=p_business_id or t.business_id is null)
  order by (t.business_id is not null) desc
  limit 1;
  if not found then return; end if;

  v_local_target := v_target at time zone v_timezone;
  if v_local_target::time < time '09:00' then
    v_local_target := v_local_target::date + time '09:00';
  elsif v_local_target::time >= time '18:00' then
    v_local_target := (v_local_target::date + 1) + time '09:00';
  end if;

  v_scheduled_for := v_local_target at time zone v_timezone;
  if v_scheduled_for >= v_appointment.starts_at then return; end if;
  v_window_start := (v_local_target::date + time '09:00') at time zone v_timezone;
  v_window_end := (v_local_target::date + time '18:00') at time zone v_timezone;

  insert into public.appointment_reminder_queue(
    business_id,appointment_id,customer_id,template_id,reminder_kind,
    scheduled_for,send_window_starts_at,send_window_ends_at,
    consent_at,consent_version,template_body_snapshot
  ) values (
    p_business_id,v_appointment.id,v_appointment.customer_id,v_template.id,v_kind,
    v_scheduled_for,v_window_start,v_window_end,
    v_appointment.whatsapp_reminder_consent_at,v_appointment.whatsapp_reminder_consent_version,v_template.body
  )
  on conflict (business_id,appointment_id,reminder_kind,scheduled_for) do nothing;
end;
$$;
revoke all on function private.queue_appointment_reminder(uuid,uuid) from public,anon,authenticated;

create or replace function private.sync_appointment_reminder_queue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cancel_reason text;
begin
  if tg_op='UPDATE' then
    if new.status='cancelled' then
      v_cancel_reason := 'appointment_cancelled';
    elsif new.status='completed' then
      v_cancel_reason := 'appointment_completed';
    elsif new.status='no_show' then
      v_cancel_reason := 'appointment_no_show';
    elsif new.whatsapp_reminder_consent_at is null then
      v_cancel_reason := 'consent_withdrawn';
    elsif old.starts_at is distinct from new.starts_at
       or old.ends_at is distinct from new.ends_at then
      v_cancel_reason := 'appointment_rescheduled';
    elsif old.status is distinct from new.status and new.status <> 'confirmed' then
      v_cancel_reason := 'appointment_changed';
    end if;

    if v_cancel_reason is not null then
      update public.appointment_reminder_queue q
      set status='cancelled',cancelled_at=now(),cancellation_reason=v_cancel_reason
      where q.business_id=new.business_id and q.appointment_id=new.id and q.status='scheduled';
    end if;
  end if;

  if new.status='confirmed' and new.whatsapp_reminder_consent_at is not null then
    perform private.queue_appointment_reminder(new.id,new.business_id);
  end if;
  return new;
end;
$$;
revoke all on function private.sync_appointment_reminder_queue() from public,anon,authenticated;

create trigger appointments_sync_reminder_queue
  after insert or update of status,starts_at,ends_at,whatsapp_reminder_consent_at
  on public.appointments
  for each row execute function private.sync_appointment_reminder_queue();

-- Sobrecarga para registrar consentimento específico de lembretes sem misturá-lo
-- ao consentimento de marketing. A assinatura antiga permanece compatível.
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
revoke all on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz,boolean)
  from public,anon,authenticated;
grant execute on function public.public_create_booking(text,uuid,uuid,timestamptz,text,text,boolean,boolean,boolean,text,text,timestamptz,boolean)
  to service_role;

comment on table public.appointment_reminder_queue is
  'Fila de preparação. Não possui executor, integração externa ou estado de envio; somente scheduled/cancelled.';
comment on table public.whatsapp_reminder_templates is
  'Modelos de texto para futura integração WhatsApp. Nenhum modelo é enviado nesta fase.';
comment on function private.queue_appointment_reminder(uuid,uuid) is
  'Prepara lembrete com consentimento e janela local 09:00–18:00; não envia mensagens.';
