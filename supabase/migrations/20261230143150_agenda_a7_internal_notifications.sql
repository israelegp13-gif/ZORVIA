-- ZORVIA A7 — notificações internas, restritas ao estabelecimento e destinatário.
create table public.internal_notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in (
    'new_appointment','appointment_cancelled','appointment_rescheduled',
    'appointment_check_in','queue_check_in'
  )),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(body) <= 500),
  entity_type text not null check (entity_type in ('appointment','walk_in_queue')),
  entity_id uuid not null,
  event_key text not null check (char_length(event_key) between 1 and 180),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint internal_notifications_event_recipient_unique
    unique (business_id, recipient_user_id, event_key)
);

create index internal_notifications_inbox_idx
  on public.internal_notifications (business_id, recipient_user_id, created_at desc);
create index internal_notifications_unread_idx
  on public.internal_notifications (business_id, recipient_user_id, created_at desc)
  where read_at is null;

alter table public.internal_notifications enable row level security;
revoke all on table public.internal_notifications from anon, authenticated;
grant select on table public.internal_notifications to authenticated;

create or replace function private.can_read_internal_notifications(p_business_id uuid)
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
        bm.role in ('owner','admin','manager')
        or (
          bm.role = 'professional'
          and exists (
            select 1
            from public.professionals p
            where p.business_id = p_business_id
              and p.user_id = (select auth.uid())
              and p.is_active = true
          )
        )
      )
  );
$$;
revoke all on function private.can_read_internal_notifications(uuid) from public, anon;
grant execute on function private.can_read_internal_notifications(uuid) to authenticated;

create policy internal_notifications_recipient_read
  on public.internal_notifications
  for select to authenticated
  using (
    recipient_user_id = (select auth.uid())
    and private.can_read_internal_notifications(business_id)
  );

create or replace function public.mark_internal_notification_read(
  p_business_id uuid,
  p_notification_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated_id uuid;
begin
  if (select auth.uid()) is null
     or not private.can_read_internal_notifications(p_business_id) then
    return false;
  end if;

  update public.internal_notifications n
  set read_at = coalesce(n.read_at, now())
  where n.id = p_notification_id
    and n.business_id = p_business_id
    and n.recipient_user_id = (select auth.uid())
  returning n.id into v_updated_id;

  return v_updated_id is not null;
end;
$$;
revoke all on function public.mark_internal_notification_read(uuid,uuid) from public, anon;
grant execute on function public.mark_internal_notification_read(uuid,uuid) to authenticated;

-- Função privada de emissão: não é uma API de escrita acessível ao cliente.
create or replace function private.emit_internal_notification(
  p_business_id uuid,
  p_recipient_user_id uuid,
  p_event_type text,
  p_title text,
  p_body text,
  p_entity_type text,
  p_entity_id uuid,
  p_event_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient_user_id is null then return; end if;
  insert into public.internal_notifications (
    business_id, recipient_user_id, event_type, title, body,
    entity_type, entity_id, event_key
  ) values (
    p_business_id, p_recipient_user_id, p_event_type, p_title, left(p_body,500),
    p_entity_type, p_entity_id, p_event_key
  )
  on conflict (business_id, recipient_user_id, event_key) do nothing;
end;
$$;
revoke all on function private.emit_internal_notification(uuid,uuid,text,text,text,text,uuid,text)
  from public, anon, authenticated;

create or replace function private.notify_business_staff(
  p_business_id uuid,
  p_professional_id uuid,
  p_event_type text,
  p_title text,
  p_body text,
  p_entity_type text,
  p_entity_id uuid,
  p_event_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient record;
begin
  for v_recipient in
    select bm.user_id as recipient_user_id
    from public.business_members bm
    where bm.business_id = p_business_id and bm.role = 'owner'
    union
    select p.user_id as recipient_user_id
    from public.professionals p
    where p.business_id = p_business_id
      and p.id = p_professional_id
      and p.user_id is not null
      and p.is_active = true
  loop
    perform private.emit_internal_notification(
      p_business_id, v_recipient.recipient_user_id, p_event_type,
      p_title, p_body, p_entity_type, p_entity_id, p_event_key
    );
  end loop;
end;
$$;
revoke all on function private.notify_business_staff(uuid,uuid,text,text,text,text,uuid,text)
  from public, anon, authenticated;

create or replace function private.notify_appointment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_name text;
  v_body text;
begin
  select c.full_name into v_customer_name
  from public.customers c
  where c.id = new.customer_id and c.business_id = new.business_id;
  v_body := coalesce(v_customer_name, 'Cliente') || ' • ' || new.service_name_snapshot;

  if tg_op = 'INSERT' then
    perform private.notify_business_staff(
      new.business_id, new.professional_id, 'new_appointment',
      'Novo agendamento', v_body, 'appointment', new.id,
      'appointment:' || new.id::text || ':created'
    );
    return new;
  end if;

  if old.status is distinct from new.status and new.status = 'cancelled' then
    perform private.notify_business_staff(
      new.business_id, new.professional_id, 'appointment_cancelled',
      'Agendamento cancelado', v_body, 'appointment', new.id,
      'appointment:' || new.id::text || ':cancelled'
    );
  elsif old.status is distinct from new.status and new.status = 'checked_in' then
    perform private.notify_business_staff(
      new.business_id, new.professional_id, 'appointment_check_in',
      'Cliente chegou', v_body, 'appointment', new.id,
      'appointment:' || new.id::text || ':checked-in'
    );
  end if;

  if new.status <> 'cancelled'
     and (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at) then
    perform private.notify_business_staff(
      new.business_id, new.professional_id, 'appointment_rescheduled',
      'Agendamento remarcado', v_body, 'appointment', new.id,
      'appointment:' || new.id::text || ':rescheduled:' ||
        to_char(new.starts_at at time zone 'UTC','YYYYMMDDHH24MISS.US') || ':' ||
        to_char(new.ends_at at time zone 'UTC','YYYYMMDDHH24MISS.US')
    );
  end if;
  return new;
end;
$$;

create trigger appointments_internal_notifications
  after insert or update of status, starts_at, ends_at on public.appointments
  for each row execute function private.notify_appointment_event();

create or replace function private.notify_walk_in_queue_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_name text;
  v_service_name text;
  v_professional_id uuid;
begin
  if new.status <> 'waiting_validation' then return new; end if;

  select c.full_name into v_customer_name
  from public.customers c
  where c.id = new.customer_id and c.business_id = new.business_id;
  select s.name into v_service_name
  from public.services s
  where s.id = new.service_id and s.business_id = new.business_id;
  v_professional_id := coalesce(new.assigned_professional_id, new.preferred_professional_id);

  perform private.notify_business_staff(
    new.business_id, v_professional_id, 'queue_check_in',
    'Nova entrada na fila',
    coalesce(v_customer_name,'Cliente') || ' • ' || coalesce(v_service_name,'Serviço'),
    'walk_in_queue', new.id, 'walk-in:' || new.id::text || ':check-in'
  );
  return new;
end;
$$;

create trigger walk_in_queue_internal_notifications
  after insert on public.walk_in_queue
  for each row execute function private.notify_walk_in_queue_event();

comment on table public.internal_notifications is
  'Inbox interna por destinatário e estabelecimento. Não envia e-mail, SMS ou WhatsApp.';
comment on function public.mark_internal_notification_read(uuid,uuid) is
  'Marca como lida somente uma notificação pertencente ao usuário autenticado no estabelecimento informado.';
