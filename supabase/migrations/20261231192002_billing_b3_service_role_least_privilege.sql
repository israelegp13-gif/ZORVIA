-- ZORVIA Billing B3 — least-privilege service_role grants.
-- The Edge Functions require only read/write operations listed below.
-- Remove inherited broad table privileges (TRUNCATE, TRIGGER, REFERENCES, etc.).
revoke all on table
  public.business_members,
  public.subscription_plans,
  public.businesses,
  public.billing_checkout_sessions,
  public.business_subscriptions,
  public.billing_webhook_events
from service_role;

grant select on table
  public.business_members,
  public.subscription_plans,
  public.businesses
to service_role;

grant select, insert, update on table
  public.billing_checkout_sessions,
  public.business_subscriptions,
  public.billing_webhook_events
to service_role;
