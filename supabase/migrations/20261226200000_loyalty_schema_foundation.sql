-- ZORVIA — fundação segura do programa de fidelização (MVP)
-- Somente estrutura: concessão de carimbos e resgates permanecem desabilitados
-- até que as RPCs transacionais e os testes de concorrência sejam entregues.

create unique index if not exists customer_visits_business_id_id_uidx
  on public.customer_visits (business_id, id);

create table public.loyalty_programs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  status text not null default 'draft'
    check (status in ('draft','active','paused','ended')),
  stamps_required smallint not null default 5 check (stamps_required between 2 and 30),
  reward_title text not null check (char_length(trim(reward_title)) between 2 and 100),
  reward_description text check (reward_description is null or char_length(reward_description) <= 500),
  validity_days integer check (validity_days is null or validity_days between 1 and 3650),
  created_by uuid not null references auth.users(id) on delete restrict,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  check ((status = 'active' and activated_at is not null) or status <> 'active')
);
create unique index loyalty_programs_one_open_per_business
  on public.loyalty_programs (business_id)
  where status in ('draft','active','paused');

create table public.loyalty_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  program_id uuid not null,
  customer_id uuid not null,
  status text not null default 'active' check (status in ('active','withdrawn')),
  joined_at timestamptz not null default now(),
  consented_at timestamptz not null default now(),
  consent_method text not null check (consent_method in ('in_person','digital','verbal')),
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, program_id, customer_id),
  foreign key (business_id, program_id)
    references public.loyalty_programs (business_id, id) on delete restrict,
  foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  check ((status = 'active' and withdrawn_at is null) or (status = 'withdrawn' and withdrawn_at is not null))
);

create table public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  program_id uuid not null,
  membership_id uuid not null,
  cycle_number integer not null check (cycle_number > 0),
  title_snapshot text not null,
  description_snapshot text,
  status text not null default 'available'
    check (status in ('available','redeemed','expired','revoked')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, membership_id, cycle_number),
  foreign key (business_id, program_id)
    references public.loyalty_programs (business_id, id) on delete restrict,
  foreign key (business_id, membership_id)
    references public.loyalty_memberships (business_id, id) on delete restrict,
  check (expires_at is null or expires_at > issued_at)
);

create table public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  program_id uuid not null,
  membership_id uuid not null,
  customer_id uuid not null,
  event_type text not null check (event_type in
    ('stamp','reversal','reward_issued','reward_redeemed','reward_expired','reward_revoked','adjustment')),
  quantity integer not null default 1 check (quantity > 0),
  source_visit_id uuid,
  reverses_entry_id uuid,
  reward_id uuid,
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 4096),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, program_id)
    references public.loyalty_programs (business_id, id) on delete restrict,
  foreign key (business_id, membership_id)
    references public.loyalty_memberships (business_id, id) on delete restrict,
  foreign key (business_id, customer_id)
    references public.customers (business_id, id) on delete restrict,
  foreign key (business_id, source_visit_id)
    references public.customer_visits (business_id, id) on delete restrict,
  foreign key (business_id, reverses_entry_id)
    references public.loyalty_ledger (business_id, id) on delete restrict,
  foreign key (business_id, reward_id)
    references public.loyalty_rewards (business_id, id) on delete restrict,
  check ((event_type = 'stamp' and source_visit_id is not null)
      or (event_type <> 'stamp')),
  check ((event_type = 'reversal' and reverses_entry_id is not null)
      or (event_type <> 'reversal'))
);
create unique index loyalty_ledger_one_stamp_per_visit
  on public.loyalty_ledger (business_id, program_id, source_visit_id)
  where event_type = 'stamp';
create unique index loyalty_ledger_idempotency_uidx
  on public.loyalty_ledger (business_id, idempotency_key)
  where idempotency_key is not null;
create index loyalty_ledger_membership_timeline_idx
  on public.loyalty_ledger (business_id, membership_id, created_at desc);
create index loyalty_ledger_customer_timeline_idx
  on public.loyalty_ledger (business_id, customer_id, created_at desc);

create table public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  reward_id uuid not null,
  redeemed_at timestamptz not null default now(),
  redeemed_by uuid not null references auth.users(id) on delete restrict,
  notes text check (notes is null or char_length(notes) <= 500),
  unique (business_id, reward_id),
  foreign key (business_id, reward_id)
    references public.loyalty_rewards (business_id, id) on delete restrict
);

create index loyalty_memberships_customer_idx
  on public.loyalty_memberships (business_id, customer_id, joined_at desc);
create index loyalty_rewards_membership_status_idx
  on public.loyalty_rewards (business_id, membership_id, status, issued_at desc);

create trigger loyalty_programs_set_updated_at before update on public.loyalty_programs
  for each row execute function private.set_updated_at();
create trigger loyalty_memberships_set_updated_at before update on public.loyalty_memberships
  for each row execute function private.set_updated_at();

-- Ledger imutável: correções futuras serão eventos compensatórios, nunca UPDATE/DELETE.
create or replace function private.reject_loyalty_ledger_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'loyalty_ledger_is_append_only';
end;
$$;
create trigger loyalty_ledger_append_only
  before update or delete on public.loyalty_ledger
  for each row execute function private.reject_loyalty_ledger_mutation();
revoke all on function private.reject_loyalty_ledger_mutation() from public, anon, authenticated;

alter table public.loyalty_programs enable row level security;
alter table public.loyalty_memberships enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.loyalty_ledger enable row level security;
alter table public.loyalty_redemptions enable row level security;

-- Leitura somente por membros do mesmo estabelecimento.
create policy loyalty_programs_select_member on public.loyalty_programs
  for select to authenticated using (private.is_business_member(business_id));
create policy loyalty_memberships_select_member on public.loyalty_memberships
  for select to authenticated using (private.is_business_member(business_id));
create policy loyalty_rewards_select_member on public.loyalty_rewards
  for select to authenticated using (private.is_business_member(business_id));
create policy loyalty_ledger_select_member on public.loyalty_ledger
  for select to authenticated using (private.is_business_member(business_id));
create policy loyalty_redemptions_select_member on public.loyalty_redemptions
  for select to authenticated using (private.is_business_member(business_id));

-- Escritas ainda não são concedidas: somente RPCs transacionais futuras
-- poderão conceder carimbos, emitir recompensas, estornar ou resgatar.
revoke all on table public.loyalty_programs, public.loyalty_memberships,
  public.loyalty_rewards, public.loyalty_ledger, public.loyalty_redemptions
  from anon, authenticated;
grant select on table public.loyalty_programs, public.loyalty_memberships,
  public.loyalty_rewards, public.loyalty_ledger, public.loyalty_redemptions
  to authenticated;

comment on table public.loyalty_programs is 'Configuração do programa de carimbos; um programa aberto por estabelecimento.';
comment on table public.loyalty_memberships is 'Adesão explícita e consentida da cliente ao programa; não representa consentimento de marketing.';
comment on table public.loyalty_ledger is 'Livro-razão append-only de fidelização; fonte canônica para progresso e auditoria.';
comment on table public.loyalty_rewards is 'Recompensas emitidas com snapshot das condições no momento da concessão.';
comment on table public.loyalty_redemptions is 'Registro único de resgate por recompensa; operações serão atômicas via RPC.';
