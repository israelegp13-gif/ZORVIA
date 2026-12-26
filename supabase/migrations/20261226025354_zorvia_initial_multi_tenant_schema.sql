-- ZORVIA — schema inicial (fundação multi-tenant)
--
-- Tabelas: businesses, profiles, business_members e customers.
-- Todas com Row Level Security (RLS) habilitado e políticas de isolamento
-- por negócio: um usuário só enxerga e altera dados dos negócios dos
-- quais é membro. Nenhuma política é permissiva/aberta.
--
-- Loyalty (fidelização) NÃO entra nesta migration: o MVP ainda não foi
-- validado. Ver docs/adr/0001-supabase-como-backend.md.

-- ---------------------------------------------------------------------------
-- Extensões e funções auxiliares
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto;

-- Schema privado: não é exposto pela API do Supabase. As funções daqui são
-- usadas só pelas políticas de RLS.
create schema if not exists private;

-- Mantém updated_at sempre atualizado em qualquer UPDATE.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- Negócio (tenant): salão, clínica ou outro negócio de serviços.
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Quem criou o negócio. Serve para o bootstrap: o criador pode se
  -- registrar como primeiro membro (owner) logo após criar o negócio.
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.businesses is
  'Negócios (tenants) da plataforma. Cada negócio isola seus próprios dados.';

-- Perfil público do usuário autenticado (1 para 1 com auth.users).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Perfil de cada usuário autenticado, ligado a auth.users pelo mesmo id.';

-- Vínculo entre usuário e negócio, com papel (owner/admin/member).
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, user_id)
);

comment on table public.business_members is
  'Membros de cada negócio e seus papéis: owner, admin ou member.';

create index business_members_user_id_idx
  on public.business_members (user_id);

-- Cliente final do negócio (a pessoa atendida pelo salão/clínica).
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) > 0),
  email text,
  phone text,
  notes text,
  -- Consentimento para comunicações (lembretes, campanhas). Começa negado:
  -- só vira true com autorização explícita do cliente.
  communication_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.customers is
  'Clientes finais de cada negócio. Sempre filtrados por business_id via RLS.';

create index customers_business_id_idx
  on public.customers (business_id);

-- Triggers de updated_at.
create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function private.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger business_members_set_updated_at
  before update on public.business_members
  for each row execute function private.set_updated_at();

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function private.set_updated_at();

-- Cria o perfil automaticamente quando um usuário se cadastra no Auth.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Funções auxiliares de autorização (security definer)
--
-- Rodam como dono das tabelas para consultar business_members sem cair na
-- recursão de RLS (a política de business_members não pode consultar a
-- própria business_members diretamente).
-- ---------------------------------------------------------------------------

-- O usuário logado é membro deste negócio?
create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members
    where business_id = target_business_id
      and user_id = (select auth.uid())
  );
$$;

-- O usuário logado tem um destes papéis neste negócio?
create or replace function private.has_business_role(
  target_business_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members
    where business_id = target_business_id
      and user_id = (select auth.uid())
      and role = any (allowed_roles)
  );
$$;

-- O usuário logado foi quem criou este negócio? (bootstrap do primeiro owner)
create or replace function private.is_business_creator(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.businesses
    where id = target_business_id
      and created_by = (select auth.uid())
  );
$$;

-- O usuário logado divide algum negócio com o usuário informado?
-- (para enxergar o perfil de colegas de equipe, e de mais ninguém)
create or replace function private.shares_business_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members mine
    join public.business_members theirs
      on theirs.business_id = mine.business_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = target_user_id
  );
$$;

-- As políticas de RLS executam estas funções como o usuário autenticado.
grant usage on schema private to authenticated;
grant execute on function private.is_business_member(uuid) to authenticated;
grant execute on function private.has_business_role(uuid, text[]) to authenticated;
grant execute on function private.is_business_creator(uuid) to authenticated;
grant execute on function private.shares_business_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.businesses enable row level security;
alter table public.profiles enable row level security;
alter table public.business_members enable row level security;
alter table public.customers enable row level security;

-- businesses: membro enxerga; qualquer usuário logado cria o próprio
-- negócio (created_by precisa ser ele mesmo); owner/admin editam;
-- só owner exclui.
create policy "businesses_select_member"
  on public.businesses for select to authenticated
  using (private.is_business_member(id));

create policy "businesses_insert_creator"
  on public.businesses for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "businesses_update_owner_admin"
  on public.businesses for update to authenticated
  using (private.has_business_role(id, array['owner', 'admin']))
  with check (private.has_business_role(id, array['owner', 'admin']));

create policy "businesses_delete_owner"
  on public.businesses for delete to authenticated
  using (private.has_business_role(id, array['owner']));

-- profiles: cada um enxerga o próprio perfil e o de colegas de negócio;
-- cria e edita só o próprio. Sem política de delete (o perfil some junto
-- com o usuário do Auth, via cascade).
create policy "profiles_select_self_or_teammate"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or private.shares_business_with(id)
  );

create policy "profiles_insert_self"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_self"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- business_members: membro enxerga a equipe do próprio negócio.
-- Inserção: o criador do negócio se registra como primeiro owner
-- (bootstrap), ou um owner/admin adiciona membros.
-- Alteração de papel: só owner. Saída: o próprio membro ou um owner.
create policy "business_members_select_member"
  on public.business_members for select to authenticated
  using (private.is_business_member(business_id));

create policy "business_members_insert_bootstrap_or_manager"
  on public.business_members for insert to authenticated
  with check (
    (
      user_id = (select auth.uid())
      and role = 'owner'
      and private.is_business_creator(business_id)
    )
    or private.has_business_role(business_id, array['owner', 'admin'])
  );

create policy "business_members_update_owner"
  on public.business_members for update to authenticated
  using (private.has_business_role(business_id, array['owner']))
  with check (private.has_business_role(business_id, array['owner']));

create policy "business_members_delete_self_or_owner"
  on public.business_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_business_role(business_id, array['owner'])
  );

-- customers: qualquer membro do negócio gerencia os clientes dele;
-- ninguém acessa clientes de outro negócio.
create policy "customers_select_member"
  on public.customers for select to authenticated
  using (private.is_business_member(business_id));

create policy "customers_insert_member"
  on public.customers for insert to authenticated
  with check (private.is_business_member(business_id));

create policy "customers_update_member"
  on public.customers for update to authenticated
  using (private.is_business_member(business_id))
  with check (private.is_business_member(business_id));

create policy "customers_delete_member"
  on public.customers for delete to authenticated
  using (private.is_business_member(business_id));
