-- Public business showcase: profile, portfolio and appointment-verified reviews.
-- Public clients never query these tables directly; the Edge Function calls the RPCs below.

create table if not exists public.business_public_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  specialty text not null default '',
  bio text not null default '',
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_public_profiles_specialty_length check (char_length(specialty) <= 100),
  constraint business_public_profiles_bio_length check (char_length(bio) <= 1200)
);

alter table public.business_public_profiles enable row level security;
revoke all on public.business_public_profiles from anon, authenticated;
grant select on public.business_public_profiles to authenticated;
grant insert (business_id, specialty, bio) on public.business_public_profiles to authenticated;
grant update (specialty, bio, updated_at) on public.business_public_profiles to authenticated;

create policy business_public_profiles_select_member
  on public.business_public_profiles for select to authenticated
  using (private.is_business_member(business_id));
create policy business_public_profiles_insert_manager
  on public.business_public_profiles for insert to authenticated
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy business_public_profiles_update_manager
  on public.business_public_profiles for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (private.has_business_role(business_id, array['owner','admin','manager']));

alter table public.services add column if not exists photo_url text;

create table if not exists public.business_portfolio_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  image_url text not null,
  caption text not null default '',
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_portfolio_items_caption_length check (char_length(caption) <= 180),
  constraint business_portfolio_items_sort_order check (sort_order between 0 and 500)
);
create or replace function private.enforce_business_portfolio_limit()
returns trigger
language plpgsql set search_path = ''
as $$
declare current_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.business_id::text, 0));
  select count(*) into current_count
  from public.business_portfolio_items
  where business_id = new.business_id;
  if current_count >= 20 then
    raise exception 'business_portfolio_limit_reached' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_business_portfolio_limit() from public, anon;
grant execute on function private.enforce_business_portfolio_limit() to authenticated;
create trigger business_portfolio_limit_before_insert
  before insert on public.business_portfolio_items
  for each row execute function private.enforce_business_portfolio_limit();

create index if not exists business_portfolio_items_public_order_idx
  on public.business_portfolio_items (business_id, sort_order, created_at)
  where is_published = true;
alter table public.business_portfolio_items enable row level security;
revoke all on public.business_portfolio_items from anon, authenticated;
grant select, insert, update, delete on public.business_portfolio_items to authenticated;
create policy business_portfolio_items_select_member
  on public.business_portfolio_items for select to authenticated
  using (private.is_business_member(business_id));
create policy business_portfolio_items_insert_manager
  on public.business_portfolio_items for insert to authenticated
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy business_portfolio_items_update_manager
  on public.business_portfolio_items for update to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']))
  with check (private.has_business_role(business_id, array['owner','admin','manager']));
create policy business_portfolio_items_delete_manager
  on public.business_portfolio_items for delete to authenticated
  using (private.has_business_role(business_id, array['owner','admin','manager']));

create table if not exists public.business_review_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid not null,
  customer_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default (now() + interval '30 days'),
  used_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint business_review_invites_appointment_unique unique (appointment_id),
  constraint business_review_invites_appointment_fk foreign key (business_id, appointment_id)
    references public.appointments(business_id, id) on delete cascade,
  constraint business_review_invites_customer_fk foreign key (business_id, customer_id)
    references public.customers(business_id, id) on delete cascade
);
create index if not exists business_review_invites_active_idx
  on public.business_review_invites (token_hash, expires_at) where used_at is null;

create table if not exists public.business_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid not null,
  customer_id uuid not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '',
  created_at timestamptz not null default now(),
  constraint business_reviews_one_per_appointment unique (appointment_id),
  constraint business_reviews_appointment_fk foreign key (business_id, appointment_id)
    references public.appointments(business_id, id) on delete cascade,
  constraint business_reviews_customer_fk foreign key (business_id, customer_id)
    references public.customers(business_id, id) on delete cascade,
  constraint business_reviews_body_length check (char_length(body) <= 1000)
);
create index if not exists business_reviews_public_idx
  on public.business_reviews (business_id, created_at desc);
alter table public.business_review_invites enable row level security;
alter table public.business_reviews enable row level security;
revoke all on public.business_review_invites, public.business_reviews from anon, authenticated;
grant select on public.business_reviews to authenticated;
create policy business_reviews_select_member
  on public.business_reviews for select to authenticated
  using (private.is_business_member(business_id));

-- Uploads use a public bucket for public showcase images. The folder is the business UUID.
-- Compare as text to avoid unsafe casts from attacker-controlled object paths.
create or replace function private.has_business_role_by_folder(target_business_id text, allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.business_members bm
    where bm.business_id::text = target_business_id
      and bm.user_id = (select auth.uid())
      and bm.role = any(allowed_roles)
  );
$$;
revoke all on function private.has_business_role_by_folder(text,text[]) from public, anon;
grant execute on function private.has_business_role_by_folder(text,text[]) to authenticated;

create policy business_media_insert_manager
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'business-media'
    and private.has_business_role_by_folder((storage.foldername(name))[1], array['owner','admin','manager'])
  );
create policy business_media_delete_manager
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'business-media'
    and private.has_business_role_by_folder((storage.foldername(name))[1], array['owner','admin','manager'])
  );

create or replace function public.issue_business_review_invitation(
  p_business_id uuid, p_appointment_id uuid, p_token_hash text, p_created_by uuid
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_customer_id uuid; v_invite_id uuid;
begin
  if p_created_by is null or not exists (
    select 1 from public.business_members bm
    where bm.business_id=p_business_id and bm.user_id=p_created_by and bm.role in ('owner','admin','manager')
  ) then
    raise exception 'business_review_manager_required' using errcode = '42501';
  end if;
  if p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'business_review_invalid_token' using errcode = '22023';
  end if;
  select a.customer_id into v_customer_id
  from public.appointments a
  where a.business_id = p_business_id and a.id = p_appointment_id and a.status = 'completed'
    and exists (
      select 1 from public.customer_visits v
      where v.business_id = a.business_id and v.source_appointment_id = a.id and v.reversed_at is null
    );
  if v_customer_id is null then
    raise exception 'business_review_requires_completed_visit' using errcode = '22023';
  end if;
  if exists (select 1 from public.business_reviews r where r.business_id=p_business_id and r.appointment_id=p_appointment_id) then
    raise exception 'business_review_already_submitted' using errcode = '23505';
  end if;
  insert into public.business_review_invites(business_id, appointment_id, customer_id, token_hash, created_by)
  values (p_business_id, p_appointment_id, v_customer_id, p_token_hash, p_created_by)
  on conflict (appointment_id) do update
    set token_hash = excluded.token_hash, expires_at = now() + interval '30 days', used_at = null, created_by = excluded.created_by
    where business_review_invites.business_id = excluded.business_id
      and business_review_invites.used_at is null
      and not exists (select 1 from public.business_reviews r where r.business_id=excluded.business_id and r.appointment_id=excluded.appointment_id)
  returning id into v_invite_id;
  if v_invite_id is null then
    raise exception 'business_review_already_submitted' using errcode = '23505';
  end if;
end;
$$;

create or replace function public.public_business_review_context(p_token_hash text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select jsonb_build_object(
    'businessName', b.name,
    'logoUrl', b.logo_url,
    'serviceName', a.service_name_snapshot,
    'expiresAt', i.expires_at
  )
  from public.business_review_invites i
  join public.appointments a on a.business_id=i.business_id and a.id=i.appointment_id
  join public.businesses b on b.id=i.business_id
  where i.token_hash=p_token_hash and i.used_at is null and i.expires_at > now()
    and a.status='completed'
    and exists (select 1 from public.customer_visits v where v.business_id=i.business_id and v.source_appointment_id=i.appointment_id and v.reversed_at is null)
  limit 1;
$$;

create or replace function public.public_submit_business_review(p_token_hash text, p_rating integer, p_body text default '')
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_invite public.business_review_invites%rowtype;
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 or char_length(coalesce(p_body,'')) > 1000 then
    raise exception 'business_review_invalid_input' using errcode='22023';
  end if;
  select * into v_invite from public.business_review_invites
  where token_hash=p_token_hash and used_at is null and expires_at > now()
  for update;
  if not found then return false; end if;
  if not exists (
    select 1 from public.appointments a
    join public.customer_visits v on v.business_id=a.business_id and v.source_appointment_id=a.id
    where a.business_id=v_invite.business_id and a.id=v_invite.appointment_id
      and a.customer_id=v_invite.customer_id and a.status='completed' and v.reversed_at is null
  ) then return false; end if;
  insert into public.business_reviews(business_id, appointment_id, customer_id, rating, body)
  values (v_invite.business_id, v_invite.appointment_id, v_invite.customer_id, p_rating, trim(coalesce(p_body,'')));
  update public.business_review_invites set used_at=now() where id=v_invite.id;
  return true;
end;
$$;

-- Expand the existing QR RPC. The browser still receives only this curated JSON payload.
create or replace function public.public_entry_context(p_token_hash text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select jsonb_build_object(
    'business', jsonb_build_object(
      'name', b.name, 'logoUrl', b.logo_url, 'coverUrl', b.cover_url,
      'timezone', b.timezone, 'specialty', coalesce(nullif(p.specialty,''), b.segment, ''),
      'bio', coalesce(p.bio,''), 'isVerified', coalesce(p.is_verified,false),
      'address', nullif(concat_ws(', ', b.address_line, b.city, b.state), ''),
      'phone', b.phone, 'whatsapp', b.whatsapp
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
    )
  )
  from public.business_entry_links l
  join public.businesses b on b.id=l.business_id
  left join public.business_public_profiles p on p.business_id=b.id
  where l.token_hash=p_token_hash and l.revoked_at is null
  limit 1;
$$;

revoke all on function public.issue_business_review_invitation(uuid,uuid,text,uuid) from public, anon, authenticated;
revoke all on function public.public_business_review_context(text) from public, anon, authenticated;
revoke all on function public.public_submit_business_review(text,integer,text) from public, anon, authenticated;
revoke all on function public.public_entry_context(text) from public, anon, authenticated;
grant execute on function public.issue_business_review_invitation(uuid,uuid,text,uuid) to service_role;
grant execute on function public.public_business_review_context(text) to service_role;
grant execute on function public.public_submit_business_review(text,integer,text) to service_role;
grant execute on function public.public_entry_context(text) to service_role;

        then ((storage.foldername(name))[1])::uuid else null end,
      array['owner','admin','manager']
    )
  );
create policy business_media_delete_manager
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'business-media'
    and (storage.foldername(name))[1] = (select (auth.jwt()->>'sub'))
    and private.has_business_role(((storage.foldername(name))[1])::uuid, array['owner','admin','manager'])
  );

create or replace function public.issue_business_review_invitation(
  p_business_id uuid, p_appointment_id uuid, p_token_hash text, p_created_by uuid
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_customer_id uuid;
begin
  if p_created_by is null or not exists (
    select 1 from public.business_members bm
    where bm.business_id=p_business_id and bm.user_id=p_created_by and bm.role in ('owner','admin','manager')
  ) then
    raise exception 'business_review_manager_required' using errcode = '42501';
  end if;
  if p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'business_review_invalid_token' using errcode = '22023';
  end if;
  select a.customer_id into v_customer_id
  from public.appointments a
  where a.business_id = p_business_id and a.id = p_appointment_id and a.status = 'completed'
    and exists (
      select 1 from public.customer_visits v
      where v.business_id = a.business_id and v.source_appointment_id = a.id and v.reversed_at is null
    );
  if v_customer_id is null then
    raise exception 'business_review_requires_completed_visit' using errcode = '22023';
  end if;
  if exists (select 1 from public.business_reviews r where r.business_id=p_business_id and r.appointment_id=p_appointment_id) then
    raise exception 'business_review_already_submitted' using errcode = '23505';
  end if;
  insert into public.business_review_invites(business_id, appointment_id, customer_id, token_hash, created_by)
  values (p_business_id, p_appointment_id, v_customer_id, p_token_hash, p_created_by)
  on conflict (appointment_id) do update
    set token_hash = excluded.token_hash, expires_at = now() + interval '30 days', used_at = null, created_by = excluded.created_by
    where business_review_invites.business_id = excluded.business_id
      and business_review_invites.used_at is null
      and not exists (select 1 from public.business_reviews r where r.business_id=excluded.business_id and r.appointment_id=excluded.appointment_id);
end;
$$;

create or replace function public.public_business_review_context(p_token_hash text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select jsonb_build_object(
    'businessName', b.name,
    'logoUrl', b.logo_url,
    'serviceName', a.service_name_snapshot,
    'expiresAt', i.expires_at
  )
  from public.business_review_invites i
  join public.appointments a on a.business_id=i.business_id and a.id=i.appointment_id
  join public.businesses b on b.id=i.business_id
  where i.token_hash=p_token_hash and i.used_at is null and i.expires_at > now()
    and a.status='completed'
    and exists (select 1 from public.customer_visits v where v.business_id=i.business_id and v.source_appointment_id=i.appointment_id and v.reversed_at is null)
  limit 1;
$$;

create or replace function public.public_submit_business_review(p_token_hash text, p_rating integer, p_body text default '')
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_invite public.business_review_invites%rowtype;
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 or char_length(coalesce(p_body,'')) > 1000 then
    raise exception 'business_review_invalid_input' using errcode='22023';
  end if;
  select * into v_invite from public.business_review_invites
  where token_hash=p_token_hash and used_at is null and expires_at > now()
  for update;
  if not found then return false; end if;
  if not exists (
    select 1 from public.appointments a
    join public.customer_visits v on v.business_id=a.business_id and v.source_appointment_id=a.id
    where a.business_id=v_invite.business_id and a.id=v_invite.appointment_id
      and a.customer_id=v_invite.customer_id and a.status='completed' and v.reversed_at is null
  ) then return false; end if;
  insert into public.business_reviews(business_id, appointment_id, customer_id, rating, body)
  values (v_invite.business_id, v_invite.appointment_id, v_invite.customer_id, p_rating, trim(coalesce(p_body,'')));
  update public.business_review_invites set used_at=now() where id=v_invite.id;
  return true;
end;
$$;

-- Expand the existing QR RPC. The browser still receives only this curated JSON payload.
create or replace function public.public_entry_context(p_token_hash text)
returns jsonb
language sql security definer set search_path = ''
as $$
  select jsonb_build_object(
    'business', jsonb_build_object(
      'name', b.name, 'logoUrl', b.logo_url, 'coverUrl', b.cover_url,
      'timezone', b.timezone, 'specialty', coalesce(nullif(p.specialty,''), b.segment, ''),
      'bio', coalesce(p.bio,''), 'isVerified', coalesce(p.is_verified,false),
      'address', nullif(concat_ws(', ', b.address_line, b.city, b.state), ''),
      'phone', b.phone, 'whatsapp', b.whatsapp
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
        from public.business_reviews r where r.business_id=b.id
      ), '[]'::jsonb),
      'count', (select count(*) from public.business_reviews r where r.business_id=b.id),
      'average', (select round(avg(r.rating)::numeric,1) from public.business_reviews r where r.business_id=b.id)
    ),
    'loyaltyProgram', (
      select jsonb_build_object('active', true, 'name', lp.name, 'description', lp.description)
      from public.loyalty_programs lp where lp.business_id=b.id and lp.status='active' limit 1
    )
  )
  from public.business_entry_links l
  join public.businesses b on b.id=l.business_id
  left join public.business_public_profiles p on p.business_id=b.id
  where l.token_hash=p_token_hash and l.revoked_at is null
  limit 1;
$$;

revoke all on function public.issue_business_review_invitation(uuid,uuid,text,uuid) from public, anon, authenticated;
revoke all on function public.public_business_review_context(text) from public, anon, authenticated;
revoke all on function public.public_submit_business_review(text,integer,text) from public, anon, authenticated;
revoke all on function public.public_entry_context(text) from public, anon, authenticated;
grant execute on function public.issue_business_review_invitation(uuid,uuid,text,uuid) to service_role;
grant execute on function public.public_business_review_context(text) to service_role;
grant execute on function public.public_submit_business_review(text,integer,text) to service_role;
grant execute on function public.public_entry_context(text) to service_role;
