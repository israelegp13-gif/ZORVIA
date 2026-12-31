-- B2: CPF/CNPJ do responsável financeiro cifrado e isolado do Data API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'zorvia_billing_tax_id_key') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'zorvia_billing_tax_id_key',
      'Chave de cifragem de CPF/CNPJ de cobrança da ZORVIA'
    );
  end if;
end
$$;

create table if not exists private.billing_customer_tax_ids (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  encrypted_tax_id bytea not null,
  document_type text not null check (document_type in ('CPF', 'CNPJ')),
  last_four text not null check (last_four ~ '^[0-9]{4}$'),
  updated_at timestamptz not null default now()
);
alter table private.billing_customer_tax_ids enable row level security;
revoke all on table private.billing_customer_tax_ids from public, anon, authenticated, service_role;

create or replace function private.store_billing_customer_tax_id(target_business_id uuid, tax_id text)
returns table(document_type text, last_four text)
language plpgsql
security definer
set search_path = pg_catalog, public, private, vault, extensions
as $$
declare
  secret text;
  normalized text := regexp_replace(coalesce(tax_id, ''), '[^0-9]', '', 'g');
  kind text;
begin
  if length(normalized) = 11 then kind := 'CPF';
  elsif length(normalized) = 14 then kind := 'CNPJ';
  else raise exception 'invalid_tax_id_length' using errcode = '22023';
  end if;

  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'zorvia_billing_tax_id_key'
  limit 1;
  if secret is null then raise exception 'billing_tax_id_key_unavailable'; end if;

  insert into private.billing_customer_tax_ids as stored
    (business_id, encrypted_tax_id, document_type, last_four, updated_at)
  values
    (target_business_id, extensions.pgp_sym_encrypt(normalized, secret, 'cipher-algo=aes256'), kind, right(normalized, 4), now())
  on conflict (business_id) do update set
    encrypted_tax_id = excluded.encrypted_tax_id,
    document_type = excluded.document_type,
    last_four = excluded.last_four,
    updated_at = now();

  return query select kind, right(normalized, 4);
end
$$;

create or replace function private.get_billing_customer_tax_id(target_business_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, private, vault, extensions
as $$
declare
  secret text;
  result text;
begin
  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'zorvia_billing_tax_id_key'
  limit 1;
  if secret is null then raise exception 'billing_tax_id_key_unavailable'; end if;

  select extensions.pgp_sym_decrypt(encrypted_tax_id, secret)
    into result
  from private.billing_customer_tax_ids
    where business_id = target_business_id;
  return result;
end
$$;

revoke all on function private.store_billing_customer_tax_id(uuid, text) from public, anon, authenticated;
revoke all on function private.get_billing_customer_tax_id(uuid) from public, anon, authenticated;
grant execute on function private.store_billing_customer_tax_id(uuid, text) to service_role;
grant execute on function private.get_billing_customer_tax_id(uuid) to service_role;

-- Wrappers no schema exposto: somente service_role pode chamar as rotinas cifradas.
create or replace function public.billing_store_tax_id(target_business_id uuid, tax_id text)
returns table(document_type text, last_four text)
language sql
security invoker
set search_path = pg_catalog, public, private
as $$
  select * from private.store_billing_customer_tax_id(target_business_id, tax_id);
$$;

create or replace function public.billing_get_tax_id(target_business_id uuid)
returns text
language sql
security invoker
set search_path = pg_catalog, public, private
as $$
  select private.get_billing_customer_tax_id(target_business_id);
$$;

revoke all on function public.billing_store_tax_id(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_get_tax_id(uuid) from public, anon, authenticated;
grant execute on function public.billing_store_tax_id(uuid, text) to service_role;
grant execute on function public.billing_get_tax_id(uuid) to service_role;
