-- B2 membership lookup: grant only read access to the server-side service role.
-- No access is granted to anon/authenticated and no row data is modified.
grant select on table public.business_members to service_role;
