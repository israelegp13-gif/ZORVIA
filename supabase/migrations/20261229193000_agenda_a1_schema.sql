-- ZORVIA — Agenda A1: schema, isolamento e ocupação concorrente.
-- Não cria RPCs nem expõe endpoints públicos. Agenda não reutiliza customer_visits.

create extension if not exists btree_gist with schema extensions;

-- Chaves compostas usadas para impedir referências entre estabelecimentos.
create unique index if not exists services_business_id_id_uidx
  on public.services (business_id, id);
create unique index if not exists professionals_business_id_id_uidx
  on public.professionals (business_id, id);

-- Ajustes de expediente por profissional. Ausência de linha = herda business_hours.
create table public.professional_business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  professional_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at time,
  closes_at time,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_business_hours_state_check check (
    (is_closed and opens_at is null and closes_at is null)
    or (not is_closed and opens_at is not null and closes_at is not null and closes_at > opens_at)
  ),
  constraint professional_business_hours_professional_day_key unique (professional_id, day_of_week),
  constraint professional_business_hours_professional_business_fk
    foreign key (business_id, professional_id)
    references public.professionals (business_id, id) on delete cascade
);

create trigger professional_business_hours_set_updated_at
  before update on public.professional_business_hours
  for each row execute function private.set_updated_at();

-- Agenda: um registro por reserva com horário definido.
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  customer_id uuid not null,
  service_id uuid not null,
  professional_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed','checked_in','completed','cancelled','no_show')),
  source text not null default 'staff' check (source in ('public_qr','staff','walk_in')),
  service_name_snapshot text not null check (char_length(trim(service_name_snapshot)) > 0),
  duration_minutes_snapshot integer not null check (duration_minutes_snapshot between 5 and 1440),
  price_snapshot numeric(10,2) not null default 0 check (price_snapshot >= 0),
  professional_name_snapshot text not null check (char_length(trim(professional_name_snapshot)) > 0),
  customer_notes text check (customer_notes is null or char_length(customer_notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete set null,
  cancellation_reason text check (cancellation_reason is null or char_length(cancellation_reason) between 3 and 500),
  constraint appointments_time_check check (ends_at > starts_at),
  constraint appointments_duration_check check (ends_at = starts_at + make_interval(mins => duration_minutes_snapshot)),
  constraint appointments_customer_business_fk
    foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  constraint appointments_service_business_fk
    foreign key (business_id, service_id)
    references public.services (business_id, id) on delete restrict,
  constraint appointments_professional_business_fk
    foreign key (business_id, professional_id)
    references public.professionals (business_id, id) on delete restrict,
  constraint appointments_cancel_state_check check (
    (status = 'cancelled' and cancelled_at is not null and cancellation_reason is not null)
    or (status <> 'cancelled' and cancelled_at is null and cancellation_reason is null)
  )
);

create index appointments_business_starts_idx on public.appointments (business_id, starts_at);
create index appointments_professional_starts_idx on public.appointments (business_id, professional_id, starts_at);
create index appointments_customer_starts_idx on public.appointments (business_id, customer_id, starts_at desc);
create index appointments_status_starts_idx on public.appointments (business_id, status, starts_at);

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function private.set_updated_at();

create unique index appointments_business_id_id_uidx
  on public.appointments (business_id, id);

-- Fonte única de ocupação: appointment e block competem na mesma exclusion constraint.
-- Faixas [) permitem um atendimento começar exatamente quando o anterior termina.
create table public.calendar_reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  professional_id uuid not null,
  appointment_id uuid,
  reservation_type text not null check (reservation_type in ('appointment','block')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active','released')),
  block_reason text check (block_reason is null or char_length(block_reason) between 3 and 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint calendar_reservations_time_check check (ends_at > starts_at),
  constraint calendar_reservations_type_link_check check (
    (reservation_type = 'appointment' and appointment_id is not null and block_reason is null)
    or (reservation_type = 'block' and appointment_id is null and block_reason is not null)
  ),
  constraint calendar_reservations_appointment_unique unique (appointment_id),
  constraint calendar_reservations_professional_business_fk
    foreign key (business_id, professional_id)
    references public.professionals (business_id, id) on delete restrict,
  constraint calendar_reservations_appointment_business_fk
    foreign key (business_id, appointment_id)
    references public.appointments (business_id, id) on delete cascade,
  constraint calendar_reservations_no_overlap
    exclude using gist (
      business_id extensions.gist_uuid_ops with =,
      professional_id extensions.gist_uuid_ops with =,
      tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status = 'active')
);

create index calendar_reservations_business_range_idx
  on public.calendar_reservations using gist (business_id, tstzrange(starts_at, ends_at, '[)'));
create index calendar_reservations_professional_active_idx
  on public.calendar_reservations (business_id, professional_id, starts_at)
  where status = 'active';

-- Fila de chegada sem horário: não ocupa a grade até que A4/A5 atribua um slot.
create table public.walk_in_queue (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  customer_id uuid not null,
  service_id uuid not null,
  preferred_professional_id uuid,
  assigned_professional_id uuid,
  status text not null default 'waiting_validation'
    check (status in ('waiting_validation','accepted','in_service','completed','cancelled','declined')),
  queue_date date not null,
  position integer not null check (position > 0),
  checked_in_at timestamptz not null default now(),
  validated_at timestamptz,
  validated_by uuid references auth.users(id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint walk_in_queue_customer_business_fk
    foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  constraint walk_in_queue_service_business_fk
    foreign key (business_id, service_id)
    references public.services (business_id, id) on delete restrict,
  constraint walk_in_queue_preferred_professional_fk
    foreign key (business_id, preferred_professional_id)
    references public.professionals (business_id, id) on delete restrict,
  constraint walk_in_queue_assigned_professional_fk
    foreign key (business_id, assigned_professional_id)
    references public.professionals (business_id, id) on delete restrict,
  constraint walk_in_queue_validation_state_check check (
    (status = 'waiting_validation' and validated_at is null)
    or (status <> 'waiting_validation' and validated_at is not null)
  )
);

create unique index walk_in_queue_active_position_uidx
  on public.walk_in_queue (business_id, queue_date, position)
  where status in ('waiting_validation','accepted','in_service');
create index walk_in_queue_business_day_status_idx
  on public.walk_in_queue (business_id, queue_date, status, position);
create index walk_in_queue_customer_idx
  on public.walk_in_queue (business_id, customer_id, checked_in_at desc);

create trigger walk_in_queue_set_updated_at
  before update on public.walk_in_queue
  for each row execute function private.set_updated_at();

-- Transições são explícitas; estados terminais não podem ser reabertos silenciosamente.
create or replace function private.enforce_appointment_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = old.status then return new; end if;
  if not (
    (old.status = 'confirmed' and new.status in ('checked_in','cancelled','no_show'))
    or (old.status = 'checked_in' and new.status in ('completed','cancelled'))
  ) then
    raise exception 'appointment_status_transition_not_allowed: % -> %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger appointments_status_transition
  before update of status on public.appointments
  for each row execute function private.enforce_appointment_status_transition();

-- Cancelar libera a faixa na mesma transação da mudança de status.
create or replace function private.release_cancelled_appointment_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.calendar_reservations
    set status = 'released'
    where appointment_id = new.id and business_id = new.business_id and status = 'active';
  end if;
  return new;
end;
$$;

create trigger appointments_release_reservation
  after update of status on public.appointments
  for each row execute function private.release_cancelled_appointment_reservation();

create or replace function private.enforce_walk_in_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = old.status then return new; end if;
  if not (
    (old.status = 'waiting_validation' and new.status in ('accepted','declined','cancelled'))
    or (old.status = 'accepted' and new.status in ('in_service','cancelled'))
    or (old.status = 'in_service' and new.status in ('completed','cancelled'))
  ) then
    raise exception 'walk_in_status_transition_not_allowed: % -> %', old.status, new.status
      using errcode = '23514';
  end if;
  if old.status = 'waiting_validation' and new.status <> 'waiting_validation' then
    new.validated_at := coalesce(new.validated_at, now());
  end if;
  return new;
end;
$$;

create trigger walk_in_status_transition
  before update of status on public.walk_in_queue
  for each row execute function private.enforce_walk_in_status_transition();

-- RLS: leitura/escrita autenticada limitada a membros do mesmo estabelecimento.
-- A autorização fina por papel será aplicada pelas RPCs de staff nas fases seguintes.
alter table public.professional_business_hours enable row level security;
alter table public.appointments enable row level security;
alter table public.calendar_reservations enable row level security;
alter table public.walk_in_queue enable row level security;

revoke all on table public.professional_business_hours, public.appointments,
  public.calendar_reservations, public.walk_in_queue from anon, authenticated;
grant select on table public.professional_business_hours,
  public.appointments, public.calendar_reservations, public.walk_in_queue to authenticated;
-- Escritas ficam fechadas até as RPCs transacionais A3–A5; a UI não pode
-- criar appointment sem ocupação pareada nem alterar estado sem validação.

create policy professional_business_hours_member_all
  on public.professional_business_hours for all to authenticated
  using (private.is_business_member(business_id))
  with check (private.is_business_member(business_id));

create policy appointments_member_all
  on public.appointments for all to authenticated
  using (private.is_business_member(business_id))
  with check (private.is_business_member(business_id));

create policy calendar_reservations_member_all
  on public.calendar_reservations for all to authenticated
  using (private.is_business_member(business_id))
  with check (private.is_business_member(business_id));

create policy walk_in_queue_member_all
  on public.walk_in_queue for all to authenticated
  using (private.is_business_member(business_id))
  with check (private.is_business_member(business_id));

comment on table public.appointments is
  'Agendamentos futuros e em andamento. Não substitui customer_visits, que registra somente atendimentos concluídos.';
comment on table public.calendar_reservations is
  'Fonte única de ocupação por profissional; appointment e block disputam a mesma exclusion constraint GiST.';
comment on table public.walk_in_queue is
  'Fila de chegada sem horário; não bloqueia a agenda até atribuição de profissional e faixa.';
comment on table public.professional_business_hours is
  'Ajustes por profissional; dias sem registro herdam business_hours do estabelecimento.';
