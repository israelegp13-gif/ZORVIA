-- ZORVIA A2 — QR público permanente, revogável e catálogo público mínimo.
create table public.business_entry_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  rotated_at timestamptz
);
create unique index business_entry_links_one_active_per_business on public.business_entry_links (business_id) where revoked_at is null;
create index business_entry_links_business_created_idx on public.business_entry_links (business_id, created_at desc);
alter table public.business_entry_links enable row level security;
revoke all on public.business_entry_links from public, anon, authenticated;
grant all on public.business_entry_links to service_role;

create or replace function public.public_entry_context(p_token_hash text)
returns jsonb language sql security definer set search_path = ''
as $$
 select jsonb_build_object(
  'business', jsonb_build_object('name',b.name,'logoUrl',b.logo_url,'timezone',b.timezone),
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'description',s.description,'durationMinutes',s.duration_minutes,'price',s.price) order by s.name) from public.services s where s.business_id=b.id and s.is_active=true),'[]'::jsonb),
  'professionals',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name) from public.professionals p where p.business_id=b.id and p.is_active=true),'[]'::jsonb)
 )
 from public.business_entry_links l join public.businesses b on b.id=l.business_id
 where l.token_hash=p_token_hash and l.revoked_at is null limit 1;
$$;
revoke all on function public.public_entry_context(text) from public, anon, authenticated;
grant execute on function public.public_entry_context(text) to service_role;

create or replace function public.issue_business_entry_link(p_business_id uuid,p_token_hash text,p_created_by uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
 if auth.uid() is null or auth.uid() <> p_created_by then raise exception 'business_entry_owner_required' using errcode='42501'; end if;
 if p_token_hash !~ '^[a-f0-9]{64}$' then raise exception 'business_entry_invalid_token_hash' using errcode='22023'; end if;
 if not exists(select 1 from public.business_members bm where bm.business_id=p_business_id and bm.user_id=p_created_by and bm.role in ('owner','admin')) then raise exception 'business_entry_owner_required' using errcode='42501'; end if;
 update public.business_entry_links set revoked_at=now(),rotated_at=now() where business_id=p_business_id and revoked_at is null;
 insert into public.business_entry_links(business_id,token_hash,created_by) values(p_business_id,p_token_hash,auth.uid());
end;
$$;
revoke all on function public.issue_business_entry_link(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.issue_business_entry_link(uuid,text,uuid) to service_role;

create or replace function public.revoke_business_entry_link(p_business_id uuid,p_revoked_by uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed integer;
begin
 if auth.uid() is null or auth.uid() <> p_revoked_by then raise exception 'business_entry_owner_required' using errcode='42501'; end if;
 if not exists(select 1 from public.business_members bm where bm.business_id=p_business_id and bm.user_id=p_revoked_by and bm.role in ('owner','admin')) then raise exception 'business_entry_owner_required' using errcode='42501'; end if;
 update public.business_entry_links set revoked_at=now() where business_id=p_business_id and revoked_at is null;
 get diagnostics changed=row_count;
 return changed>0;
end;
$$;
revoke all on function public.revoke_business_entry_link(uuid,uuid) from public, anon, authenticated;
grant execute on function public.revoke_business_entry_link(uuid,uuid) to service_role;
comment on table public.business_entry_links is 'QR permanente do estabelecimento; somente SHA-256 do token é persistido. Token puro é exibido uma única vez.';
