begin;
select plan(7);

select ok(has_table_privilege('service_role','public.business_members','SELECT'),'service_role lê business_members');
select ok(has_table_privilege('service_role','public.business_subscriptions','SELECT'),'service_role lê business_subscriptions');
select ok(has_table_privilege('service_role','public.subscription_plans','SELECT'),'service_role lê subscription_plans');
select ok(has_table_privilege('service_role','public.businesses','SELECT'),'service_role lê businesses');
select ok(has_table_privilege('service_role','public.billing_checkout_sessions','SELECT'),'service_role lê sessões e pode usar RETURNING');
select ok(has_table_privilege('service_role','public.billing_checkout_sessions','INSERT'),'service_role cria sessões de checkout');
select ok(has_table_privilege('service_role','public.billing_checkout_sessions','UPDATE'),'service_role atualiza estado das sessões');

select * from finish();
rollback;
