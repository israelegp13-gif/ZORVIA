-- B2 checkout: permissões mínimas para o caminho server-side com service_role.
-- Leituras: vínculo, assinatura atual, catálogo e estabelecimento.
grant select on table
  public.business_members,
  public.business_subscriptions,
  public.subscription_plans,
  public.businesses
to service_role;

-- Escrita da sessão de checkout: criação e atualização de estado/retorno do provedor.
-- SELECT é necessário para o INSERT ... RETURNING id usado pela Edge Function.
grant select, insert, update on table public.billing_checkout_sessions to service_role;
