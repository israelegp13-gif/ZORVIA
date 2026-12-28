-- Secure, revocable bearer links for customer loyalty cards.
-- Raw tokens are never persisted; only SHA-256 digests are stored.
create table if not exists public.loyalty_card_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  membership_id uuid not null references public.loyalty_memberships(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  last_accessed_at timestamptz,
  constraint loyalty_card_links_token_hash_format check (token_hash ~ '^[a-f0-9]{64}$'),
  constraint loyalty_card_links_expiry check (expires_at > created_at)
);

create index if not exists loyalty_card_links_membership_active_idx
  on public.loyalty_card_links (business_id, membership_id, expires_at)
  where revoked_at is null;

alter table public.loyalty_card_links enable row level security;
revoke all on table public.loyalty_card_links from anon, authenticated;
