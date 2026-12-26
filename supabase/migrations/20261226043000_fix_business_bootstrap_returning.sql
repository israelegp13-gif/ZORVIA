-- ZORVIA — corrige bootstrap do estabelecimento sob RLS.
-- INSERT ... RETURNING exigia também passar pela policy SELECT, que só libera
-- membros existentes. Como o membro owner ainda não existe nesse instante,
-- geramos o UUID antes e não usamos RETURNING.

create or replace function public.create_business_with_owner(
  p_name text,
  p_slug text,
  p_segment text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_business_id uuid := gen_random_uuid();
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then raise exception 'authentication_required'; end if;
  if p_name is null or char_length(trim(p_name)) = 0 then raise exception 'business_name_required'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'invalid_business_slug'; end if;

  insert into public.businesses (id, name, slug, created_by, segment)
  values (new_business_id, trim(p_name), p_slug, current_user_id, nullif(trim(p_segment), ''));

  insert into public.business_members (business_id, user_id, role)
  values (new_business_id, current_user_id, 'owner');

  return new_business_id;
end;
$$;

comment on function public.create_business_with_owner(text, text, text) is
  'Cria um estabelecimento e associa o usuário autenticado como owner em uma única transação, sem depender de SELECT policy no INSERT inicial.';
