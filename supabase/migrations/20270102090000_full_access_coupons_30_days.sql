-- ZORVIA — cupons de acesso completo por 30 dias.
-- Cupons são armazenados como SHA-256; o código puro só existe no momento de criação/resgate.
create schema if not exists private;

create table private.full_access_coupons (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  label text not null default 'Acesso completo por 30 dias',
  is_active boolean not null default true,
  expires_at timestamptz,
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table private.business_full_access_grants (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references private.full_access_coupons(id) on delete restrict,
  business_id uuid not null references public.businesses(id) on delete restrict,
  redeemed_by uuid not null references auth.users(id) on delete restrict,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint business_full_access_grant_period check (expires_at = starts_at + interval '30 days'),
  unique (coupon_id, business_id)
);

create index business_full_access_grants_active_idx
  on private.business_full_access_grants (business_id, expires_at desc);

alter table private.full_access_coupons enable row level security;
alter table private.business_full_access_grants enable row level security;
revoke all on table private.full_access_coupons, private.business_full_access_grants from public, anon, authenticated;
grant select, insert, update on table private.full_access_coupons to service_role;
grant select, insert on table private.business_full_access_grants to service_role;

create or replace function public.redeem_full_access_coupon(
  target_business_id uuid,
  target_code text
)
returns table (starts_at timestamptz, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_code text := upper(regexp_replace(trim(coalesce(target_code, '')), '[^A-Z0-9-]', '', 'g'));
  coupon_row private.full_access_coupons%rowtype;
  grant_start timestamptz := clock_timestamp();
begin
  if current_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if target_business_id is null or not private.has_business_role(target_business_id, array['owner','admin']) then
    raise exception 'business_owner_or_admin_required' using errcode = '42501';
  end if;
  if char_length(normalized_code) < 8 or char_length(normalized_code) > 64 then
    raise exception 'coupon_invalid' using errcode = '22023';
  end if;

  select * into coupon_row
  from private.full_access_coupons
  where code_hash = encode(public.digest(normalized_code, 'sha256'), 'hex')
  for update;

  if not found or not coupon_row.is_active
     or (coupon_row.expires_at is not null and coupon_row.expires_at <= grant_start)
     or (coupon_row.max_redemptions is not null and coupon_row.redemption_count >= coupon_row.max_redemptions) then
    raise exception 'coupon_invalid_or_unavailable' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_business_id::text, 0));

  if exists (
    select 1 from private.business_full_access_grants g
    where g.business_id = target_business_id and g.expires_at > grant_start
  ) then
    raise exception 'business_already_has_full_access' using errcode = '23505';
  end if;

  insert into private.business_full_access_grants
    (coupon_id, business_id, redeemed_by, starts_at, expires_at)
  values
    (coupon_row.id, target_business_id, current_user_id, grant_start, grant_start + interval '30 days')
  returning business_full_access_grants.starts_at, business_full_access_grants.expires_at
    into starts_at, expires_at;

  update private.full_access_coupons
  set redemption_count = redemption_count + 1, updated_at = now()
  where id = coupon_row.id;

  return next;
end;
$$;

revoke all on function public.redeem_full_access_coupon(uuid,text) from public, anon;
grant execute on function public.redeem_full_access_coupon(uuid,text) to authenticated;

-- Um grant ativo libera todas as feature keys, sem alterar plano, cobrança ou dados.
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
  select
    exists (
      select 1
      from private.business_full_access_grants g
      where g.business_id = target_business_id
        and g.starts_at <= now()
        and g.expires_at > now()
    )
    or exists (
      select 1
      from public.business_subscriptions s
      join public.subscription_plans p on p.code = s.plan_code
      where s.business_id = target_business_id
        and p.is_active
        and (
          (s.status = 'trial' and s.trial_ends_at > now())
          or (s.status = 'active' and s.current_period_ends_at > now())
          or (s.status = 'past_due'
            and s.past_due_since is not null
            and s.past_due_since + make_interval(days => s.grace_period_days) > now())
        )
        and p.features -> target_feature = 'true'::jsonb
    );
$$;
revoke all on function private.business_has_feature(uuid,text) from public, anon, authenticated;

comment on table private.full_access_coupons is
  'Cupons de acesso completo; código armazenado apenas como SHA-256. Gerenciamento exclusivo por service_role.';
comment on table private.business_full_access_grants is
  'Histórico de concessões de acesso completo por exatamente 30 dias por estabelecimento.';


-- O cupom também suspende o bloqueio gracioso de escrita por inadimplência,
-- para que o acesso completo cubra os guards transacionais já existentes.
create or replace function private.business_billing_write_blocked(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.business_subscriptions s
      where s.business_id = target_business_id
        and s.status = 'past_due'
        and s.past_due_since is not null
        and s.past_due_since + make_interval(days => s.grace_period_days) <= now()
    )
    and not exists (
      select 1 from private.business_full_access_grants g
      where g.business_id = target_business_id
        and g.starts_at <= now()
        and g.expires_at > now()
    );
$$;
revoke all on function private.business_billing_write_blocked(uuid) from public, anon, authenticated;
