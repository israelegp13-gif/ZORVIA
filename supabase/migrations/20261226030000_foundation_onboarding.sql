-- ZORVIA — fundação de negócio e onboarding
-- Compatível com a migration inicial já aplicada no projeto (20261226025354).
-- Esta migration deve ser aplicada somente após revisão e merge do PR.

alter table public.businesses
  add column if not exists segment text,
  add column if not exists phone text,
  add column if not exists whatsapp text,
  add column if not exists address_line text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists postal_code text,
  add column if not exists logo_url text,
  add column if not exists cover_url text,
  add column if not exists timezone text not null default 'America/Sao_Paulo',
  add column if not exists onboarding_step smallint not null default 1
    check (onboarding_step between 1 and 4),
  add column if not exists onboarding_completed_at timestamptz;

comment on column public.businesses.onboarding_step is
  'Última etapa salva do onboarding; permite continuar depois.';
comment on column public.businesses.onboarding_completed_at is
  'Preenchido somente quando o onboarding obrigatório for concluído.';

create index businesses_created_by_idx on public.businesses (created_by);

alter table public.business_members
  drop constraint if exists business_members_role_check;
alter table public.business_members
  add constraint business_members_role_check
  check (role in ('owner', 'admin', 'manager', 'professional', 'attendant', 'member'));

comment on column public.business_members.role is
  'Papel do membro no estabelecimento: owner, admin, manager, professional, attendant ou member.';

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  duration_minutes integer not null default 60 check (duration_minutes between 5 and 1440),
  price numeric(10,2) not null default 0 check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index services_business_active_idx on public.services (business_id, is_active);
create trigger services_set_updated_at before update on public.services
  for each row execute function private.set_updated_at();
alter table public.services enable row level security;
create policy services_select_member on public.services
  for select to authenticated using (private.is_business_member(business_id));
create policy services_insert_manager on public.services
  for insert to authenticated
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy services_update_manager on public.services
  for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy services_delete_manager on public.services
  for delete to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']));
revoke all on public.services from anon, authenticated;
grant select, insert, update, delete on public.services to authenticated;

create table public.professionals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid,
  display_name text not null check (char_length(trim(display_name)) > 0),
  email text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professionals_business_user_member_fk
    foreign key (business_id, user_id)
    references public.business_members (business_id, user_id)
    on delete set null (user_id)
);
create index professionals_business_active_idx on public.professionals (business_id, is_active);
create index professionals_business_user_idx on public.professionals (business_id, user_id);
create trigger professionals_set_updated_at before update on public.professionals
  for each row execute function private.set_updated_at();
alter table public.professionals enable row level security;
create policy professionals_select_member on public.professionals
  for select to authenticated using (private.is_business_member(business_id));
create policy professionals_insert_manager on public.professionals
  for insert to authenticated
  with check (
    private.has_business_role(business_id, array['owner','admin','manager'])
    and (user_id is null or exists (
      select 1 from public.business_members member
      where member.business_id = professionals.business_id
        and member.user_id = professionals.user_id
    ))
  );
create policy professionals_update_manager on public.professionals
  for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (
    private.has_business_role(business_id, array['owner','admin','manager'])
    and (user_id is null or exists (
      select 1 from public.business_members member
      where member.business_id = professionals.business_id
        and member.user_id = professionals.user_id
    ))
  );
create policy professionals_delete_manager on public.professionals
  for delete to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']));
revoke all on public.professionals from anon, authenticated;
grant select, insert, update, delete on public.professionals to authenticated;

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at time,
  closes_at time,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, day_of_week),
  check (
    (is_closed and opens_at is null and closes_at is null)
    or
    (not is_closed and opens_at is not null and closes_at is not null and closes_at > opens_at)
  )
);
create index business_hours_business_idx on public.business_hours (business_id);
create trigger business_hours_set_updated_at before update on public.business_hours
  for each row execute function private.set_updated_at();
alter table public.business_hours enable row level security;
create policy business_hours_select_member on public.business_hours
  for select to authenticated using (private.is_business_member(business_id));
create policy business_hours_insert_manager on public.business_hours
  for insert to authenticated
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy business_hours_update_manager on public.business_hours
  for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy business_hours_delete_manager on public.business_hours
  for delete to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']));
revoke all on public.business_hours from anon, authenticated;
grant select, insert, update, delete on public.business_hours to authenticated;

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (char_length(trim(action)) > 0),
  entity_type text not null check (char_length(trim(entity_type)) > 0),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_business_created_idx on public.audit_events (business_id, created_at desc);
alter table public.audit_events enable row level security;
create policy audit_events_select_admin on public.audit_events
  for select to authenticated
  using (private.has_business_role(business_id, array['owner','admin']));
create policy audit_events_insert_member on public.audit_events
  for insert to authenticated
  with check (actor_user_id = (select auth.uid()) and private.is_business_member(business_id));
revoke all on public.audit_events from anon, authenticated;
grant select, insert on public.audit_events to authenticated;

-- As tabelas da fundação inicial tinham RLS, mas não tinham privilégios
-- DML para authenticated. RLS só filtra linhas; GRANT libera a chamada da API.
-- Revoga privilégios implícitos/desnecessários e concede somente DML autenticado.
revoke all on table public.businesses, public.business_members, public.profiles, public.customers
  from anon, authenticated;
grant select, insert, update, delete on table public.businesses to authenticated;
grant select, insert, update, delete on table public.business_members to authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.customers to authenticated;

-- O identificador de quem criou o estabelecimento é imutável.
create or replace function private.prevent_business_creator_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'business_creator_is_immutable';
  end if;
  return new;
end;
$$;
create trigger businesses_prevent_creator_change
  before update of created_by on public.businesses
  for each row execute function private.prevent_business_creator_change();

-- Impede que um estabelecimento fique sem nenhum proprietário ativo.
create or replace function private.prevent_last_business_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  remaining_owners integer;
begin
  if old.role <> 'owner' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform 1 from public.businesses where id = old.business_id for update;
    if found then
      select count(*) into remaining_owners
      from public.business_members
      where business_id = old.business_id
        and role = 'owner'
        and id <> old.id;

      if remaining_owners = 0 then
        raise exception 'cannot_remove_last_business_owner';
      end if;
    end if;
    return old;
  end if;

  if new.role is distinct from 'owner'
     or new.business_id is distinct from old.business_id then
    perform 1 from public.businesses where id = old.business_id for update;
    if found then
      select count(*) into remaining_owners
      from public.business_members
      where business_id = old.business_id
        and role = 'owner'
        and id <> old.id;

      if remaining_owners = 0 then
        raise exception 'cannot_remove_last_business_owner';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_last_business_owner_removal() from public, anon, authenticated;

create trigger business_members_prevent_last_owner_delete
  before delete on public.business_members
  for each row execute function private.prevent_last_business_owner_removal();

create trigger business_members_prevent_last_owner_change
  before update of role, business_id on public.business_members
  for each row execute function private.prevent_last_business_owner_removal();

drop policy if exists businesses_update_owner_admin on public.businesses;
create policy businesses_update_manager on public.businesses
  for update to authenticated
  using (private.has_business_role(id, array['owner','admin','manager']))
  with check (private.has_business_role(id, array['owner','admin','manager']));

create or replace function public.create_business_with_owner(
  p_name text,
  p_slug text,
  p_segment text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_business_id uuid;
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then raise exception 'authentication_required'; end if;
  if p_name is null or char_length(trim(p_name)) = 0 then raise exception 'business_name_required'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'invalid_business_slug'; end if;

  insert into public.businesses (name, slug, created_by, segment)
  values (trim(p_name), p_slug, current_user_id, nullif(trim(p_segment), ''))
  returning id into new_business_id;

  insert into public.business_members (business_id, user_id, role)
  values (new_business_id, current_user_id, 'owner');

  return new_business_id;
end;
$$;
revoke all on function public.create_business_with_owner(text, text, text) from public, anon;
grant execute on function public.create_business_with_owner(text, text, text) to authenticated;
comment on function public.create_business_with_owner(text, text, text) is
  'Cria um estabelecimento e associa o usuário autenticado como owner em uma única transação.';
