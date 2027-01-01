import { createClient } from "npm:@supabase/supabase-js@2";
import { asaasDate, canReactivate, getPlanChangeMode } from "./policy.ts";

const corsHeaders = { "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Origin": "*", "Vary": "Origin" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const ASAAS_BASE = "https://api-sandbox.asaas.com/v3";
type Body = { businessId?: string; action?: "list_payments" | "cancel" | "reactivate" | "change_plan"; planCode?: string };
type AsaasPayment = { id?: string; status?: string; value?: number; dueDate?: string; paymentDate?: string | null; invoiceUrl?: string | null; bankSlipUrl?: string | null; description?: string | null };

async function asaasRequest(path: string, apiKey: string, method = "GET", body?: Record<string, unknown>) {
  const response = await fetch(ASAAS_BASE + path, {
    method,
    headers: { "Content-Type": "application/json", access_token: apiKey, "User-Agent": "ZORVIA/1.0 billing-sandbox" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const first = (payload as { errors?: { code?: string }[] }).errors?.[0];
    throw new Error("asaas_" + response.status + "_" + (first?.code ?? "request_failed"));
  }
  return payload as Record<string, unknown>;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ code: "unauthorized" }, 401);
  let body: Body;
  try { body = await request.json(); } catch { return json({ code: "invalid_body" }, 400); }
  if (!body.businessId || !/^[0-9a-f-]{36}$/i.test(body.businessId) ||
      !["list_payments", "cancel", "reactivate", "change_plan"].includes(String(body.action))) {
    return json({ code: "invalid_request" }, 400);
  }

  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ code: "server_configuration_error" }, 503);
  const token = authorization.slice(7);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user?.id) return json({ code: "unauthorized" }, 401);

  const { data: membership, error: memberError } = await admin.from("business_members").select("role")
    .eq("business_id", body.businessId).eq("user_id", authData.user.id).maybeSingle();
  if (memberError) return json({ code: "membership_lookup_failed" }, 500);
  if (!membership || !["owner", "admin"].includes(membership.role)) return json({ code: "billing_role_required", message: "Somente proprietários e administradores podem gerenciar a assinatura." }, 403);

  const { data: subscription, error: subError } = await admin.from("business_subscriptions")
    .select("id,business_id,plan_code,status,amount_cents,current_period_starts_at,current_period_ends_at,trial_ends_at,provider,provider_subscription_id,cancel_at_period_end,pending_plan_code")
    .eq("business_id", body.businessId).in("status", ["trial", "active", "past_due", "canceled"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (subError) return json({ code: "subscription_lookup_failed" }, 500);
  if (!subscription) return json({ code: "subscription_not_found", message: "Nenhuma assinatura foi encontrada para este estabelecimento." }, 404);

  const apiKey = Deno.env.get("ASAAS_API_KEY");
  let providerSubscriptionId = subscription.provider_subscription_id as string | null;
  // B3 may have received CHECKOUT_PAID before Asaas exposed the recurring ID in
  // its payload. Recover only through the exact persisted externalReference.
  if (subscription.provider === "asaas" && !providerSubscriptionId && apiKey) {
    const { data: latestSession, error: sessionLookupError } = await admin.from("billing_checkout_sessions")
      .select("id,external_reference,provider_subscription_id")
      .eq("business_id", body.businessId).eq("provider", "asaas")
      .in("status", ["paid", "pending"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (sessionLookupError) return json({ code: "checkout_session_lookup_failed" }, 500);
    providerSubscriptionId = latestSession?.provider_subscription_id ?? null;
    if (!providerSubscriptionId && latestSession?.external_reference) {
      const lookup = await asaasRequest("/subscriptions?externalReference=" + encodeURIComponent(latestSession.external_reference) + "&limit=10", apiKey);
      const rows = Array.isArray(lookup.data) ? lookup.data as { id?: string; externalReference?: string }[] : [];
      const exact = rows.filter((row) => row.externalReference === latestSession.external_reference && typeof row.id === "string");
      if (exact.length > 1) return json({ code: "asaas_subscription_ambiguous", message: "Encontramos mais de uma recorrência para esta referência. O suporte precisa revisar o vínculo antes de alterar a cobrança." }, 409);
      if (exact.length === 1) providerSubscriptionId = exact[0].id!;
    }
    if (providerSubscriptionId) {
      const [{ error: subscriptionLinkError }, { error: sessionLinkError }] = await Promise.all([
        admin.from("business_subscriptions").update({ provider_subscription_id: providerSubscriptionId })
          .eq("id", subscription.id).eq("business_id", body.businessId),
        latestSession ? admin.from("billing_checkout_sessions").update({ provider_subscription_id: providerSubscriptionId })
          .eq("id", latestSession.id).eq("business_id", body.businessId) : Promise.resolve({ error: null }),
      ]);
      if (subscriptionLinkError || sessionLinkError) return json({ code: "asaas_subscription_link_failed" }, 500);
    }
  }
  const hasExternalSubscription = subscription.provider === "asaas" && !!providerSubscriptionId;
  const callAsaas = async (method: string, data?: Record<string, unknown>) => {
    if (!apiKey) throw new Error("asaas_sandbox_not_configured");
    if (!providerSubscriptionId) throw new Error("asaas_subscription_not_linked");
    return asaasRequest("/subscriptions/" + encodeURIComponent(providerSubscriptionId), apiKey, method, data);
  };

  try {
    if (body.action === "list_payments") {
      if (subscription.cancel_at_period_end) {
        const paidThrough = subscription.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_ends_at;
        if (paidThrough && Date.parse(paidThrough) <= Date.now() && subscription.status !== "canceled") {
          const { error: finalizeError } = await admin.from("business_subscriptions").update({
            status: "canceled", canceled_at: new Date().toISOString(),
          }).eq("id", subscription.id).eq("business_id", body.businessId);
          if (finalizeError) throw new Error("subscription_finalize_failed");
          return json({ payments: [], source: "local", subscriptionEnded: true });
        }
      }
      if (!hasExternalSubscription) return json({ payments: [], source: "local", message: "O histórico detalhado aparecerá quando houver cobranças vinculadas a uma assinatura externa." });
      const payload = await asaasRequest("/subscriptions/" + encodeURIComponent(providerSubscriptionId!) + "/payments?limit=50", apiKey ?? "", "GET");
      const rows = Array.isArray(payload.data) ? payload.data as AsaasPayment[] : [];
      const payments = rows.map((payment) => ({
        id: payment.id ?? "", status: payment.status ?? "UNKNOWN",
        amountCents: Math.round(Number(payment.value ?? 0) * 100),
        dueDate: payment.dueDate ?? null, paidAt: payment.paymentDate ?? null,
        invoiceUrl: payment.invoiceUrl ?? payment.bankSlipUrl ?? null,
        description: payment.description ?? "Cobrança ZORVIA",
      }));
      return json({ payments, source: "asaas" });
    }

    if (body.action === "cancel") {
      if (subscription.cancel_at_period_end) return json({ ok: true, alreadyScheduled: true });
      if (!["trial", "active", "past_due"].includes(subscription.status)) return json({ code: "subscription_not_cancellable" }, 409);
      if (hasExternalSubscription) await callAsaas("PUT", { status: "INACTIVE" });
      const { error } = await admin.from("business_subscriptions").update({
        cancel_at_period_end: true, cancellation_scheduled_at: new Date().toISOString(),
      }).eq("id", subscription.id).eq("business_id", body.businessId);
      if (error) throw new Error("subscription_cancel_schedule_failed");
      return json({ ok: true, accessUntil: subscription.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_ends_at, providerPaused: hasExternalSubscription });
    }

    if (body.action === "reactivate") {
      if (!subscription.cancel_at_period_end) return json({ code: "cancellation_not_scheduled" }, 409);
      const accessUntil = subscription.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_ends_at;
      if (!canReactivate(accessUntil)) return json({ code: "paid_period_expired", message: "O período pago terminou. Inicie uma nova assinatura para voltar a usar os recursos premium." }, 409);
      if (hasExternalSubscription) {
        const nextDueDate = asaasDate(new Date(Date.parse(accessUntil) + 86400000).toISOString());
        await callAsaas("PUT", { status: "ACTIVE", nextDueDate });
      }
      const { error } = await admin.from("business_subscriptions").update({
        cancel_at_period_end: false, cancellation_scheduled_at: null,
      }).eq("id", subscription.id).eq("business_id", body.businessId);
      if (error) throw new Error("subscription_reactivation_failed");
      return json({ ok: true, accessUntil });
    }

    if (body.action === "change_plan") {
      if (!body.planCode || !["essencial", "profissional", "premium"].includes(body.planCode)) return json({ code: "invalid_plan" }, 400);
      if (subscription.status === "past_due" || subscription.cancel_at_period_end) return json({ code: "subscription_not_changeable", message: "Regularize o pagamento ou reative a assinatura antes de trocar de plano." }, 409);
      const [{ data: currentPlan, error: currentPlanError }, { data: targetPlan, error: targetPlanError }] = await Promise.all([
        admin.from("subscription_plans").select("code,name,amount_cents,sort_order").eq("code", subscription.plan_code).single(),
        admin.from("subscription_plans").select("code,name,amount_cents,sort_order").eq("code", body.planCode).eq("is_active", true).single(),
      ]);
      if (currentPlanError || targetPlanError || !targetPlan) return json({ code: "plan_lookup_failed" }, 500);
      const mode = getPlanChangeMode(Number(currentPlan.sort_order), Number(targetPlan.sort_order));
      if (mode === "unchanged") {
        if (subscription.pending_plan_code) {
          if (hasExternalSubscription) await callAsaas("PUT", { value: Number(currentPlan.amount_cents) / 100 });
          const { error } = await admin.from("business_subscriptions").update({
            pending_plan_code: null, pending_plan_effective_at: null,
          }).eq("id", subscription.id).eq("business_id", body.businessId);
          if (error) throw new Error("pending_downgrade_cancel_failed");
          return json({ ok: true, mode, message: "Downgrade cancelado; seu plano atual foi mantido." });
        }
        return json({ ok: true, mode, message: "Este já é o plano atual." });
      }
      if (hasExternalSubscription) await callAsaas("PUT", { value: Number(targetPlan.amount_cents) / 100 });
      if (mode === "immediate_upgrade") {
        const { error } = await admin.from("business_subscriptions").update({
          plan_code: targetPlan.code, amount_cents: targetPlan.amount_cents,
          pending_plan_code: null, pending_plan_effective_at: null,
        }).eq("id", subscription.id).eq("business_id", body.businessId);
        if (error) throw new Error("subscription_upgrade_failed");
        return json({ ok: true, mode, effective: "immediate", amountCents: targetPlan.amount_cents });
      }
      const { error } = await admin.from("business_subscriptions").update({
        pending_plan_code: targetPlan.code, pending_plan_effective_at: subscription.current_period_ends_at,
      }).eq("id", subscription.id).eq("business_id", body.businessId);
      if (error) throw new Error("subscription_downgrade_schedule_failed");
      return json({ ok: true, mode, effectiveAt: subscription.current_period_ends_at, amountCents: targetPlan.amount_cents });
    }
    return json({ code: "unsupported_action" }, 400);
  } catch (error) {
    const code = error instanceof Error ? error.message : "billing_operation_failed";
    console.error("billing_manage_subscription_failed", { action: body.action, code });
    return json({ code, message: code === "asaas_sandbox_not_configured" ? "O Sandbox do Asaas não está configurado neste ambiente." : "Não foi possível concluir a operação de assinatura. Nenhuma cobrança foi criada." }, 502);
  }
});
