-- Public loyalty card view without broad tenant-table grants to service_role.
-- The raw bearer is hashed in the Edge Function; only the digest enters this RPC.
create or replace function public.view_loyalty_card_public(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.loyalty_card_links%rowtype;
  v_customer_name text;
  v_business_name text;
  v_business_logo text;
  v_program_name text;
  v_reward_title text;
  v_stamps_required integer;
  v_stamps integer;
  v_rewards jsonb;
  v_activity jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select l.* into v_link
  from public.loyalty_card_links l
  where l.token_hash = p_token_hash
    and l.revoked_at is null
    and l.expires_at > now()
  limit 1;

  if not found then return null; end if;

  select
    c.full_name,
    b.name,
    b.logo_url,
    p.name,
    p.reward_title,
    p.stamps_required
  into
    v_customer_name,
    v_business_name,
    v_business_logo,
    v_program_name,
    v_reward_title,
    v_stamps_required
  from public.loyalty_memberships m
  join public.loyalty_programs p
    on p.id = m.program_id and p.business_id = m.business_id
  join public.customers c
    on c.id = m.customer_id and c.business_id = m.business_id
  join public.businesses b
    on b.id = m.business_id
  where m.id = v_link.membership_id
    and m.business_id = v_link.business_id
    and m.status = 'active';

  if not found then return null; end if;

  select coalesce(sum(
    case
      when e.event_type = 'stamp' then e.quantity
      when e.event_type = 'reversal' then -e.quantity
      else 0
    end
  ), 0)::integer
  into v_stamps
  from public.loyalty_ledger e
  where e.business_id = v_link.business_id
    and e.membership_id = v_link.membership_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'title', r.title_snapshot,
    'status', r.status,
    'issuedAt', r.issued_at,
    'expiresAt', r.expires_at
  ) order by r.issued_at desc), '[]'::jsonb)
  into v_rewards
  from (
    select title_snapshot, status, issued_at, expires_at
    from public.loyalty_rewards
    where business_id = v_link.business_id
      and membership_id = v_link.membership_id
    order by issued_at desc
    limit 20
  ) r;

  select coalesce(jsonb_agg(jsonb_build_object(
    'type',
      case e.event_type
        when 'stamp' then 'Visita contabilizada'
        when 'reversal' then 'Ajuste de visita'
        when 'reward_issued' then 'Benefício conquistado'
        when 'reward_redeemed' then 'Benefício resgatado'
        else 'Atualização'
      end,
    'at', e.created_at
  ) order by e.created_at desc), '[]'::jsonb)
  into v_activity
  from (
    select event_type, created_at
    from public.loyalty_ledger
    where business_id = v_link.business_id
      and membership_id = v_link.membership_id
    order by created_at desc
    limit 6
  ) e;

  update public.loyalty_card_links
  set last_accessed_at = now()
  where id = v_link.id;

  v_stamps_required := greatest(1, coalesce(v_stamps_required, 1));

  return jsonb_build_object(
    'card', jsonb_build_object(
      'customerFirstName', coalesce(nullif(split_part(trim(coalesce(v_customer_name, '')), ' ', 1), ''), 'Cliente'),
      'businessName', coalesce(v_business_name, 'Estabelecimento'),
      'businessLogoUrl', v_business_logo,
      'programName', coalesce(v_program_name, 'Programa de fidelidade'),
      'rewardTitle', coalesce(v_reward_title, 'Benefício especial'),
      'stampsRequired', v_stamps_required,
      'stamps', greatest(0, v_stamps % v_stamps_required),
      'progressPercent', least(100, greatest(0, v_stamps % v_stamps_required)::numeric / v_stamps_required * 100),
      'rewards', v_rewards,
      'recentActivity', v_activity,
      'expiresAt', v_link.expires_at
    )
  );
end;
$$;

revoke all on function public.view_loyalty_card_public(text) from public, anon, authenticated;
grant execute on function public.view_loyalty_card_public(text) to service_role;
comment on function public.view_loyalty_card_public(text) is
  'Valida hash, expiração, revogação e adesão ativa; retorna somente os campos públicos do cartão.';
