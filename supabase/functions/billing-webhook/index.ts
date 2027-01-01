import { createClient } from "npm:@supabase/supabase-js@2";
import { isValidWebhookToken, mapAsaasBillingEvent, parseZorviaExternalReference, resolveBillingAssociation, shouldReclaimWebhookEvent } from "./webhook.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const safeLog = (name: string, fields: Record<string, unknown> = {}) => console.info(name, fields);
type EventPayload = {
  id?: string; event?: string;
  payment?: Record<string, unknown>;
  subscription?: Record<string, unknown>;
  checkout?: Record<string, unknown>;
};

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);
  const expectedToken = Deno.env.get("ASAAS_WEBHOOK_TOKEN");
  if (!expectedToken) {
    safeLog("billing_webhook_not_configured");
    return json({ code: "webhook_not_configured" }, 503);
  }
  if (!isValidWebhookToken(request.headers.get("asaas-access-token"), expectedToken)) {
    safeLog("billing_webhook_unauthorized");
    return json({ code: "unauthorized" }, 401);
  }

  let payload: EventPayload;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 65536) return json({ code: "payload_too_large" }, 413);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    payload = parsed as EventPayload;
  } catch {
    return json({ code: "invalid_payload" }, 400);
  }
  if (typeof payload.id !== "string" || !payload.id || payload.id.length > 200 ||
      typeof payload.event !== "string" || payload.event.length > 100) {
    return json({ code: "invalid_event" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ code: "server_configuration_error" }, 503);
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const eventId = payload.id;
  const eventType = payload.event;
  const action = mapAsaasBillingEvent(eventType);
  // Asaas Checkout webhooks carry the resource under `checkout`, not `payment`.
  // Keep payment/subscription precedence for their respective lifecycle events.
  const resource = payload.payment ?? payload.subscription ?? payload.checkout ?? {};
  const resourceId = typeof resource.id === "string" ? resource.id : null;
  const externalReference = resource.externalReference ?? payload.checkout?.externalReference;
  const reference = parseZorviaExternalReference(externalReference);
  const paymentId = payload.payment && typeof payload.payment.id === "string" ? payload.payment.id : null;
  const customerValue = resource.customer ?? payload.checkout?.customer;
  const customerId = typeof customerValue === "string" ? customerValue :
    customerValue && typeof customerValue === "object" && "id" in customerValue && typeof customerValue.id === "string"
      ? customerValue.id : null;
  const nestedSubscription = resource.subscription && typeof resource.subscription === "object"
    ? resource.subscription as Record<string, unknown> : null;
  const subscriptionId = typeof resource.subscription === "string" ? resource.subscription :
    typeof nestedSubscription?.id === "string" ? nestedSubscription.id :
    typeof payload.subscription?.id === "string" ? payload.subscription.id : null;
  const checkoutValue = resource.checkout ?? payload.checkout?.id;
  const checkoutId = typeof checkoutValue === "string" ? checkoutValue :
    checkoutValue && typeof checkoutValue === "object" && "id" in checkoutValue && typeof checkoutValue.id === "string"
      ? checkoutValue.id : null;

  // Collect only exact, provider-scoped candidates. A conflict or ambiguity is
  // rejected; identifiers are never used as fuzzy hints or across tenants.
  const candidates = new Map<string, {
    id: string; business_id: string; external_reference: string | null;
    provider_checkout_id: string | null; provider_payment_id: string | null;
    provider_subscription_id: string | null;
  }>();
  const collect = async (column: string, value: string | null) => {
    if (!value) return null;
    const { data, error } = await admin.from("billing_checkout_sessions")
      .select("id,business_id,external_reference,provider_checkout_id,provider_payment_id,provider_subscription_id")
      .eq("provider", "asaas").eq(column, value).maybeSingle();
    if (error) return error;
    if (data) candidates.set(data.id, data);
    return null;
  };
  if (typeof externalReference === "string") {
    const { data, error } = await admin.from("billing_checkout_sessions")
      .select("id,business_id,external_reference,provider_checkout_id,provider_payment_id,provider_subscription_id")
      .eq("provider", "asaas").eq("external_reference", externalReference).maybeSingle();
    if (error) return json({ code: "session_lookup_failed" }, 500);
    if (data) candidates.set(data.id, data);
  }
  for (const [column, value] of [
    ["provider_checkout_id", checkoutId],
    ["provider_payment_id", paymentId],
    ["provider_subscription_id", subscriptionId],
  ] as const) {
    const error = await collect(column, value);
    if (error) return json({ code: "session_lookup_failed" }, 500);
  }
  const association = resolveBillingAssociation([...candidates.values()], {
    businessId: reference?.businessId ?? null,
    externalReference,
    checkoutId, paymentId, subscriptionId,
  });
  const businessId = association?.business_id ?? null;
  const fallbackSessionId = association?.id ?? null;

  const { data: inserted, error: insertError } = await admin.from("billing_webhook_events")
    .insert({ event_id: eventId, event_type: eventType, business_id: businessId, provider_object_id: resourceId, processing_status: "processing" })
    .select("event_id").maybeSingle();

  if (insertError?.code === "23505") {
    const { data: existing, error: readError } = await admin.from("billing_webhook_events")
      .select("processing_status,updated_at").eq("event_id", eventId).maybeSingle();
    if (readError) return json({ code: "event_lookup_failed" }, 500);
    if (!existing) return json({ code: "event_retry" }, 503);
    if (existing.processing_status === "processed" || existing.processing_status === "ignored") {
      safeLog("billing_webhook_duplicate", { eventType });
      return json({ received: true, duplicate: true });
    }
    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
    if (!shouldReclaimWebhookEvent(existing.processing_status, existing.updated_at)) {
      return json({ received: true, processing: true });
    }
    let claimQuery = admin.from("billing_webhook_events")
      .update({ processing_status: "processing", error_code: null, processed_at: null })
      .eq("event_id", eventId).eq("processing_status", existing.processing_status);
    if (existing.processing_status === "processing") claimQuery = claimQuery.lt("updated_at", staleBefore);
    const { data: claimed, error: claimError } = await claimQuery.select("event_id").maybeSingle();
    if (claimError || !claimed) return json({ received: true, processing: true });
  } else if (insertError) {
    safeLog("billing_webhook_inbox_insert_failed", { code: insertError.code ?? "unknown" });
    return json({ code: "event_persist_failed" }, 500);
  } else if (!inserted) {
    return json({ code: "event_persist_failed" }, 500);
  }

  try {
    if (action.ignored) {
      await admin.from("billing_webhook_events").update({ processing_status: "ignored", processed_at: new Date().toISOString() }).eq("event_id", eventId);
      safeLog("billing_webhook_ignored", { eventType });
      return json({ received: true, ignored: true });
    }
    if (!businessId) {
      await admin.from("billing_webhook_events").update({ processing_status: "ignored", error_code: "external_reference_unmatched", processed_at: new Date().toISOString() }).eq("event_id", eventId);
      safeLog("billing_webhook_unmatched", { eventType });
      return json({ received: true, ignored: true });
    }

    let sessionQuery = admin.from("billing_checkout_sessions")
      .select("id,business_id,created_by,plan_code,amount_cents,status,external_reference,provider_subscription_id,provider_payment_id,provider_checkout_id,provider_customer_id")
      .eq("business_id", businessId).eq("provider", "asaas");
    if (!fallbackSessionId) {
      await admin.from("billing_webhook_events").update({ processing_status: "ignored", error_code: "external_reference_unmatched", processed_at: new Date().toISOString() }).eq("event_id", eventId);
      safeLog("billing_webhook_unmatched", { eventType });
      return json({ received: true, ignored: true });
    }
    sessionQuery = sessionQuery.eq("id", fallbackSessionId);
    const { data: session, error: sessionError } = await sessionQuery.maybeSingle();
    if (sessionError) throw Object.assign(new Error("session_lookup_failed"), { code: sessionError.code });
    if (!session) {
      await admin.from("billing_webhook_events").update({ processing_status: "ignored", error_code: "checkout_session_not_found", processed_at: new Date().toISOString() }).eq("event_id", eventId);
      safeLog("billing_webhook_unmatched", { eventType, businessId });
      return json({ received: true, ignored: true });
    }

    const resolvedSubscriptionId = subscriptionId ?? session.provider_subscription_id;
    const resolvedCheckoutId = checkoutId ?? session.provider_checkout_id;

    const updateSession: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (action.sessionStatus) {
      // Never let a delayed non-success event downgrade a paid checkout.
      if (!(session.status === "paid" && action.sessionStatus !== "paid" && action.sessionStatus !== "refunded")) updateSession.status = action.sessionStatus;
    }
    if (paymentId) updateSession.provider_payment_id = paymentId;
    if (resolvedSubscriptionId) updateSession.provider_subscription_id = resolvedSubscriptionId;
    if (customerId) updateSession.provider_customer_id = customerId;
    if (resolvedCheckoutId) updateSession.provider_checkout_id = resolvedCheckoutId;
    const { error: updateSessionError } = await admin.from("billing_checkout_sessions").update(updateSession)
      .eq("id", session.id).eq("business_id", businessId);
    if (updateSessionError) throw Object.assign(new Error("session_update_failed"), { code: updateSessionError.code });

    if (action.activate) {
      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      const subscriptionValues = {
        business_id: businessId, plan_code: session.plan_code, status: "active",
        amount_cents: session.amount_cents, currency: "BRL", billing_interval: "month",
        current_period_starts_at: now.toISOString(), current_period_ends_at: periodEnd.toISOString(),
        past_due_since: null, canceled_at: null, provider: "asaas",
        provider_customer_id: customerId ?? session.provider_customer_id,
        provider_subscription_id: resolvedSubscriptionId,
        created_by: session.created_by,
      };
      const { data: exactSubscription, error: exactError } = resolvedSubscriptionId
        ? await admin.from("business_subscriptions").select("id,status,provider_subscription_id,past_due_since,plan_code,amount_cents,current_period_ends_at,pending_plan_code,pending_plan_effective_at")
            .eq("business_id", businessId).eq("provider", "asaas").eq("provider_subscription_id", resolvedSubscriptionId).maybeSingle()
        : { data: null, error: null };
      if (exactError) throw Object.assign(new Error("subscription_lookup_failed"), { code: exactError.code });
      const { data: currentSubscription, error: currentError } = await admin.from("business_subscriptions")
        .select("id,status,provider_subscription_id,past_due_since,plan_code,amount_cents,current_period_ends_at,pending_plan_code,pending_plan_effective_at")
        .eq("business_id", businessId).in("status", ["trial", "active", "past_due"]).maybeSingle();
      if (currentError) throw Object.assign(new Error("current_subscription_lookup_failed"), { code: currentError.code });
      const existingSubscription = exactSubscription ?? (currentSubscription?.status === "past_due" || !resolvedSubscriptionId ? currentSubscription : null);
      const wasPastDue = existingSubscription?.status === "past_due";
      if (existingSubscription) {
        const activationPatch: Record<string, unknown> = {
          status: "active", past_due_since: null, canceled_at: null,
          plan_code: session.plan_code, amount_cents: session.amount_cents,
          provider_customer_id: customerId ?? session.provider_customer_id,
        };
        if (resolvedSubscriptionId) activationPatch.provider_subscription_id = resolvedSubscriptionId;
        // Apply a scheduled downgrade only when the paid period reaches its renewal.
        const pendingEffectiveAt = existingSubscription.pending_plan_effective_at
          ? Date.parse(existingSubscription.pending_plan_effective_at) : Number.POSITIVE_INFINITY;
        if (existingSubscription.pending_plan_code && pendingEffectiveAt <= now.getTime() + 36 * 60 * 60 * 1000) {
          const { data: pendingPlan, error: pendingPlanError } = await admin.from("subscription_plans")
            .select("code,amount_cents").eq("code", existingSubscription.pending_plan_code).eq("is_active", true).maybeSingle();
          if (pendingPlanError || !pendingPlan) throw Object.assign(new Error("pending_plan_lookup_failed"), { code: pendingPlanError?.code ?? "plan_not_found" });
          activationPatch.plan_code = pendingPlan.code;
          activationPatch.amount_cents = pendingPlan.amount_cents;
          activationPatch.pending_plan_code = null;
          activationPatch.pending_plan_effective_at = null;
        }
        // Duplicate delivery cannot restart a paid period. A new payment or recovery does.
        if (existingSubscription.status !== "active" || (paymentId && paymentId !== session.provider_payment_id)) {
          activationPatch.current_period_starts_at = now.toISOString();
          activationPatch.current_period_ends_at = periodEnd.toISOString();
        }
        const { error } = await admin.from("business_subscriptions").update(activationPatch)
          .eq("id", existingSubscription.id).eq("business_id", businessId);
        if (error) throw Object.assign(new Error("subscription_activate_failed"), { code: error.code });
        if (wasPastDue) {
          const { data: owners, error: ownersError } = await admin.from("business_members")
            .select("user_id").eq("business_id", businessId).in("role", ["owner", "admin"]);
          if (ownersError) throw Object.assign(new Error("billing_notice_recipients_failed"), { code: ownersError.code });
          if (owners?.length) {
            const { error: noticeError } = await admin.from("internal_notifications").insert(owners.map((owner: { user_id: string }) => ({
              business_id: businessId, recipient_user_id: owner.user_id, event_type: "billing_recovered",
              title: "Pagamento regularizado", body: "A assinatura foi reativada e os recursos premium estão disponíveis novamente.",
              entity_type: "subscription", entity_id: existingSubscription.id,
              event_key: `billing:${existingSubscription.id}:recovered:${eventId}:${owner.user_id}`,
            }))).select("id");
            if (noticeError && noticeError.code !== "23505") throw Object.assign(new Error("billing_recovery_notice_failed"), { code: noticeError.code });
          }
        }
      } else {
        if (currentSubscription && currentSubscription.status !== "trial") {
          throw Object.assign(new Error("conflicting_current_subscription"), { code: "subscription_conflict" });
        }
        if (currentSubscription?.status === "trial") {
          const { error } = await admin.from("business_subscriptions").update(subscriptionValues)
            .eq("id", currentSubscription.id).eq("business_id", businessId);
          if (error) throw Object.assign(new Error("trial_conversion_failed"), { code: error.code });
        } else {
          const { error } = await admin.from("business_subscriptions").insert(subscriptionValues);
          if (error) throw Object.assign(new Error("subscription_create_failed"), { code: error.code });
        }
      }
    } else if (action.subscriptionStatus === "past_due") {
      const { data: exactSubscription, error: exactError } = resolvedSubscriptionId
        ? await admin.from("business_subscriptions").select("id,status,past_due_since,grace_period_days")
            .eq("business_id", businessId).eq("provider", "asaas").eq("provider_subscription_id", resolvedSubscriptionId).maybeSingle()
        : { data: null, error: null };
      if (exactError) throw Object.assign(new Error("subscription_lookup_failed"), { code: exactError.code });
      const { data: currentSubscription, error: currentError } = exactSubscription ? { data: null, error: null } :
        await admin.from("business_subscriptions").select("id,status,past_due_since,grace_period_days")
          .eq("business_id", businessId).eq("provider", "asaas").in("status", ["active", "past_due"]).maybeSingle();
      if (currentError) throw Object.assign(new Error("current_subscription_lookup_failed"), { code: currentError.code });
      const targetSubscription = exactSubscription ?? currentSubscription;
      if (targetSubscription) {
        const firstPastDueAt = targetSubscription.past_due_since ?? new Date().toISOString();
        const { error } = await admin.from("business_subscriptions").update({
          status: "past_due", past_due_since: firstPastDueAt,
          ...(resolvedSubscriptionId ? { provider_subscription_id: resolvedSubscriptionId } : {}),
          ...(customerId ? { provider_customer_id: customerId } : {}),
        }).eq("id", targetSubscription.id).eq("business_id", businessId);
        if (error) throw Object.assign(new Error("subscription_status_update_failed"), { code: error.code });
        if (targetSubscription.status !== "past_due" || !targetSubscription.past_due_since) {
          const graceDays = targetSubscription.grace_period_days ?? 7;
          const { data: owners, error: ownersError } = await admin.from("business_members")
            .select("user_id").eq("business_id", businessId).in("role", ["owner", "admin"]);
          if (ownersError) throw Object.assign(new Error("billing_notice_recipients_failed"), { code: ownersError.code });
          if (owners?.length) {
            const { error: noticeError } = await admin.from("internal_notifications").insert(owners.map((owner: { user_id: string }) => ({
              business_id: businessId, recipient_user_id: owner.user_id, event_type: "billing_past_due",
              title: "Pagamento pendente",
              body: `Não identificamos a regularização. Seus recursos premium continuam disponíveis por mais ${graceDays} dias.`,
              entity_type: "subscription", entity_id: targetSubscription.id,
              event_key: `billing:${targetSubscription.id}:past_due:${firstPastDueAt}:${owner.user_id}`,
            }))).select("id");
            if (noticeError && noticeError.code !== "23505") throw Object.assign(new Error("billing_dunning_notice_failed"), { code: noticeError.code });
          }
        }
      } else {
        safeLog("billing_dunning_subscription_unmatched", { eventType, businessId });
      }
    } else if (action.subscriptionStatus && resolvedSubscriptionId) {
      const statusPatch: Record<string, unknown> = { status: action.subscriptionStatus };
      if (action.subscriptionStatus === "canceled") statusPatch.canceled_at = new Date().toISOString();
      const { error } = await admin.from("business_subscriptions").update(statusPatch)
        .eq("business_id", businessId).eq("provider", "asaas").eq("provider_subscription_id", resolvedSubscriptionId);
      if (error) throw Object.assign(new Error("subscription_status_update_failed"), { code: error.code });
    }

    await admin.from("billing_webhook_events").update({
      business_id: businessId, checkout_session_id: session.id, provider_object_id: resourceId,
      processing_status: "processed", error_code: null, processed_at: new Date().toISOString(),
    }).eq("event_id", eventId);
    safeLog("billing_webhook_processed", { eventType, businessId, sessionId: session.id });
    return json({ received: true, processed: true });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "processing_failed";
    await admin.from("billing_webhook_events").update({ processing_status: "failed", error_code: code.slice(0, 80) }).eq("event_id", eventId);
    safeLog("billing_webhook_processing_failed", { eventType, code });
    return json({ code: "processing_failed" }, 500);
  }
});
