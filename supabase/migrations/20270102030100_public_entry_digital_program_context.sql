-- Public showcase: expose only active Laço Digital campaign details through the existing curated RPC.
-- No token, customer or envelope-level data is returned. The Edge Function remains the only public gateway.
create or replace function public.public_entry_context(p_token_hash text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select jsonb_build_object(
    'business', jsonb_build_object(
      'name', b.name, 'logoUrl', b.logo_url, 'coverUrl', b.cover_url,
      'timezone', b.timezone, 'specialty', coalesce(nullif(p.specialty,''), b.segment, ''),
      'bio', coalesce(p.bio,''), 'isVerified', coalesce(p.is_verified,false),
      'address', nullif(concat_ws(', ', b.address_line, b.city, b.state), ''),\n      'phone', nullif(b.phone, ''), 'whatsapp', nullif(b.whatsapp, '')
    ),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description,
        'durationMinutes', s.duration_minutes, 'price', s.price, 'photoUrl', s.photo_url
      ) order by s.name)
      from public.services s where s.business_id=b.id and s.is_active=true
    ), '[]'::jsonb),
    'professionals', coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.display_name) order by pr.display_name)
      from public.professionals pr where pr.business_id=b.id and pr.is_active=true
    ), '[]'::jsonb),
    'portfolio', coalesce((
      select jsonb_agg(jsonb_build_object('id', pi.id, 'imageUrl', pi.image_url, 'caption', pi.caption)
        order by pi.sort_order, pi.created_at desc)
      from public.business_portfolio_items pi where pi.business_id=b.id and pi.is_published=true
    ), '[]'::jsonb),
    'reviews', jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'createdAt', r.created_at)
          order by r.created_at desc)
        from public.business_reviews r
        join public.appointments a on a.business_id=r.business_id and a.id=r.appointment_id and a.status='completed'
        join public.customer_visits v on v.business_id=r.business_id and v.source_appointment_id=r.appointment_id and v.reversed_at is null
        where r.business_id=b.id
      ), '[]'::jsonb),
      'count', (select count(*) from public.business_reviews r
        join public.appointments a on a.business_id=r.business_id and a.id=r.appointment_id and a.status='completed'
        join public.customer_visits v on v.business_id=r.business_id and v.source_appointment_id=r.appointment_id and v.reversed_at is null
        where r.business_id=b.id),
      'average', (select round(avg(r.rating)::numeric,1) from public.business_reviews r
        join public.appointments a on a.business_id=r.business_id and a.id=r.appointment_id and a.status='completed'
        join public.customer_visits v on v.business_id=r.business_id and v.source_appointment_id=r.appointment_id and v.reversed_at is null
        where r.business_id=b.id)
    ),
    'loyaltyProgram', (
      select jsonb_build_object('active', true, 'name', lp.name, 'description', lp.description)
      from public.loyalty_programs lp where lp.business_id=b.id and lp.status='active' limit 1
    ),
    'digitalProgram', jsonb_build_object(
      'active', exists (
        select 1 from public.digital_envelope_campaigns c
        where c.business_id=b.id and c.status='active'
          and current_date between c.starts_on and c.ends_on
      ),
      'campaigns', coalesce((
        select jsonb_agg(jsonb_build_object(
          'name', c.name, 'startsOn', c.starts_on, 'endsOn', c.ends_on,
          'customerGift', c.customer_gift, 'friendGift', c.friend_gift
        ) order by c.starts_on, c.created_at desc)
        from public.digital_envelope_campaigns c
        where c.business_id=b.id and c.status='active'
          and current_date between c.starts_on and c.ends_on
      ), '[]'::jsonb)
    )
  )
  from public.business_entry_links l
  join public.businesses b on b.id=l.business_id
  left join public.business_public_profiles p on p.business_id=b.id
  where l.token_hash=p_token_hash and l.revoked_at is null
  limit 1;
$$;
revoke all on function public.public_entry_context(text) from public, anon, authenticated;
grant execute on function public.public_entry_context(text) to service_role;
