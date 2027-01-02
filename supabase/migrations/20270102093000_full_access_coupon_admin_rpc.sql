-- Privileged RPCs used only by the platform-admin Edge Function.
create or replace function public.manage_full_access_coupons(
  action text,
  actor_id uuid,
  target_coupon_id uuid default null,
  target_code_hash text default null,
  target_label text default 'Acesso completo por 30 dias',
  target_max_redemptions integer default null,
  target_expires_at timestamptz default null,
  target_is_active boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_coupon_id uuid;
  result_json jsonb;
begin
  if actor_id is null then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;

  if action = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'label', c.label, 'is_active', c.is_active,
      'expires_at', c.expires_at, 'max_redemptions', c.max_redemptions,
      'redemption_count', c.redemption_count, 'created_at', c.created_at
    ) order by c.created_at desc), '[]'::jsonb)
    into result_json
    from private.full_access_coupons c;
    return result_json;
  elsif action = 'create' then
    if target_code_hash is null or target_code_hash !~ '^[0-9a-f]{64}$'
       or target_max_redemptions is not null and target_max_redemptions < 1 then
      raise exception 'invalid_coupon_parameters' using errcode = '22023';
    end if;
    insert into private.full_access_coupons
      (code_hash, label, max_redemptions, expires_at, created_by)
    values
      (target_code_hash, coalesce(nullif(trim(target_label), ''), 'Acesso completo por 30 dias'),
       target_max_redemptions, target_expires_at, actor_id)
    returning id into new_coupon_id;
    return jsonb_build_object('id', new_coupon_id);
  elsif action = 'set_active' then
    if target_coupon_id is null or target_is_active is null then
      raise exception 'invalid_coupon_parameters' using errcode = '22023';
    end if;
    update private.full_access_coupons
    set is_active = target_is_active, updated_at = now()
    where id = target_coupon_id
    returning jsonb_build_object('id', id, 'is_active', is_active) into result_json;
    if result_json is null then
      raise exception 'coupon_not_found' using errcode = 'P0002';
    end if;
    return result_json;
  end if;

  raise exception 'invalid_action' using errcode = '22023';
end;
$$;

revoke all on function public.manage_full_access_coupons(text,uuid,uuid,text,text,integer,timestamptz,boolean) from public, anon, authenticated;
grant execute on function public.manage_full_access_coupons(text,uuid,uuid,text,text,integer,timestamptz,boolean) to service_role;
