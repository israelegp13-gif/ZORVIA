-- ZORVIA — emissão e revogação atômicas dos links do cartão digital
-- A Edge Function autentica o owner; estas RPCs repetem a autorização no banco
-- e fazem a rotação do token em uma única transação PostgreSQL.

create or replace function public.issue_loyalty_card_link(
  p_business_id uuid,
  p_membership_id uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link_id uuid;
begin
  if p_created_by is null or not exists (
    select 1 from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = p_created_by
      and bm.role = 'owner'
  ) then
    raise exception 'loyalty_card_owner_required';
  end if;

  if p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at <= now()
     or p_expires_at > now() + interval '91 days' then
    raise exception 'invalid_loyalty_card_link';
  end if;

  perform 1
  from public.loyalty_memberships lm
  where lm.id = p_membership_id
    and lm.business_id = p_business_id
    and lm.status = 'active'
    and lm.consented_at is not null
  for update;

  if not found then
    raise exception 'active_consented_loyalty_membership_required';
  end if;

  update public.loyalty_card_links
  set revoked_at = now()
  where business_id = p_business_id
    and membership_id = p_membership_id
    and revoked_at is null;

  insert into public.loyalty_card_links (
    business_id, membership_id, token_hash, expires_at, created_by
  ) values (
    p_business_id, p_membership_id, p_token_hash, p_expires_at, p_created_by
  ) returning id into v_link_id;

  return v_link_id;
end;
$$;

create or replace function public.revoke_loyalty_card_links(
  p_business_id uuid,
  p_membership_id uuid,
  p_revoked_by uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_revoked_by is null or not exists (
    select 1 from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = p_revoked_by
      and bm.role = 'owner'
  ) then
    raise exception 'loyalty_card_owner_required';
  end if;

  perform 1
  from public.loyalty_memberships lm
  where lm.id = p_membership_id
    and lm.business_id = p_business_id
  for update;

  if not found then raise exception 'loyalty_membership_not_found'; end if;

  update public.loyalty_card_links
  set revoked_at = now()
  where business_id = p_business_id
    and membership_id = p_membership_id
    and revoked_at is null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid) from public, anon, authenticated;
revoke all on function public.revoke_loyalty_card_links(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid) to service_role;
grant execute on function public.revoke_loyalty_card_links(uuid,uuid,uuid) to service_role;

comment on function public.issue_loyalty_card_link(uuid,uuid,text,timestamptz,uuid) is
  'Rotaciona o link público do cartão em uma única transação, validando o owner e a adesão ativa consentida.';
comment on function public.revoke_loyalty_card_links(uuid,uuid,uuid) is
  'Revoga atomicamente os links ativos do cartão após validar o owner do estabelecimento.';
