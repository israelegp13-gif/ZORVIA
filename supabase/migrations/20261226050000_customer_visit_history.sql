-- ZORVIA — histórico de atendimentos por cliente
-- Registra serviços concluídos com dados descritivos preservados como snapshot.

create unique index if not exists customers_business_id_id_uidx
  on public.customers (business_id, id);

create table public.customer_visits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  service_name text not null check (char_length(trim(service_name)) > 0),
  professional_name text,
  occurred_at timestamptz not null default now(),
  amount numeric(10,2) check (amount is null or amount >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_visits_customer_business_fk
    foreign key (business_id, customer_id)
    references public.customers (business_id, id)
    on delete restrict
);

comment on table public.customer_visits is
  'Histórico de atendimentos concluídos, isolado por estabelecimento e vinculado à cliente.';
comment on column public.customer_visits.service_name is
  'Snapshot do nome do serviço no momento do atendimento; preserva o histórico se o catálogo mudar.';
comment on column public.customer_visits.professional_name is
  'Snapshot do nome da profissional no momento do atendimento.';

create index customer_visits_customer_timeline_idx
  on public.customer_visits (business_id, customer_id, occurred_at desc);

create trigger customer_visits_set_updated_at
  before update on public.customer_visits
  for each row execute function private.set_updated_at();

alter table public.customer_visits enable row level security;
revoke all on table public.customer_visits from anon, authenticated;
grant select, insert, update, delete on table public.customer_visits to authenticated;

create policy customer_visits_select_member
  on public.customer_visits for select to authenticated
  using (private.is_business_member(business_id));

create policy customer_visits_insert_member
  on public.customer_visits for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_business_member(business_id)
  );

create policy customer_visits_update_manager
  on public.customer_visits for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (private.has_business_role(business_id, array['owner','admin','manager']));

create policy customer_visits_delete_manager
  on public.customer_visits for delete to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']));
