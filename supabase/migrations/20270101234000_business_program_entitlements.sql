-- Program hub entitlement snapshot. Exposes only feature booleans and whether a current subscription exists.
-- It does not grant product access; transactional RPCs keep enforcing their existing guards.
create or replace function public.business_program_entitlements(target_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_has_subscription boolean;
  v_plan_code text;
begin
  if auth.uid() is null or not private.is_business_member(target_business_id) then
    raise exception 'business_membership_required' using errcode = '42501';
  end if;

  select exists (
    select 1 from public.business_subscriptions s
    where s.business_id = target_business_id
      and s.status in ('trial','active','past_due')
  ) into v_has_subscription;

  select s.plan_code into v_plan_code
  from public.business_subscriptions s
  where s.business_id = target_business_id
  order by s.created_at desc
  limit 1;

  return jsonb_build_object(
    'hasSubscription', v_has_subscription,
    'planCode', v_plan_code,
    'loyalty', private.business_has_feature(target_business_id, 'loyalty'),
    'digital_envelopes', private.business_has_feature(target_business_id, 'digital_envelopes')
  );
end;
$$;

revoke all on function public.business_program_entitlements(uuid) from public, anon, authenticated;
grant execute on function public.business_program_entitlements(uuid) to authenticated;

comment on function public.business_program_entitlements(uuid) is
  'Returns a minimal tenant-scoped program entitlement snapshot for the workspace UI. Does not replace transactional feature guards.';
