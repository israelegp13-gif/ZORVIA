import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AsaasApiError, buildBoletoCustomerPayload, buildCardCheckoutPayload,
  isValidBrazilianTaxId, normalizeTaxId, toAsaasApiError,
} from "./billing.ts";

const corsHeaders = { "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Origin": "*", "Vary": "Origin" };
const ASAAS_BASE = "https://api-sandbox.asaas.com/v3";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const logDatabaseFailure = (operation: string, error: { code?: string }) => console.error("billing_checkout_database_error", { operation, code: error.code ?? "unknown" });
type PlanCode = "essencial" | "profissional" | "premium";
type PaymentMethod = "credit_card" | "boleto_pix";
type AsaasResult = Record<string, unknown> & { errors?: { code?: string; description?: string }[] };

async function asaasRequest(path: string, apiKey: string, operation: string, init: RequestInit = {}): Promise<AsaasResult> {
  const method = init.method ?? "GET";
  const requestBody = typeof init.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : null;
  console.info("billing_checkout_asaas_request", {
    operation, method, endpoint: path.split("?")[0],
    payloadKeys: requestBody ? Object.keys(requestBody).sort() : [],
  });
  const response = await fetch(ASAAS_BASE + path, { ...init, headers: { "Content-Type": "application/json", "access_token": apiKey, "User-Agent": "ZORVIA/1.0 billing-sandbox", ...(init.headers ?? {}) } });
  const payload = await response.json().catch(() => ({})) as AsaasResult;
  if (!response.ok) {
    const customerData = requestBody?.customerData && typeof requestBody.customerData === "object"
      ? requestBody.customerData as Record<string, unknown> : {};
    const sensitiveValues = [requestBody?.name, requestBody?.email, requestBody?.cpfCnpj,
      requestBody?.phone, requestBody?.mobilePhone, customerData.name, customerData.email,
      customerData.cpfCnpj, customerData.phone, customerData.mobilePhone]
      .filter((value): value is string => typeof value === "string");
    throw toAsaasApiError(operation, response.status, payload, sensitiveValues);
  }
  return payload;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ code: "method_not_allowed", message: "Método não permitido." }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ code: "unauthorized", message: "Entre novamente para continuar." }, 401);
  let body: { businessId?: string; planCode?: PlanCode; paymentMethod?: PaymentMethod; taxId?: string };
  try { body = await request.json(); } catch { return json({ code: "invalid_body", message: "Solicitação inválida." }, 400); }
  if (!body.businessId || !/^[0-9a-f-]{36}$/i.test(body.businessId) || !["essencial", "profissional", "premium"].includes(String(body.planCode)) || !["credit_card", "boleto_pix"].includes(String(body.paymentMethod))) return json({ code: "invalid_checkout_data", message: "Selecione um plano e uma forma de pagamento válidos." }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ code: "server_configuration_error", message: "Serviço de assinatura temporariamente indisponível." }, 503);
  const token = authorization.slice("Bearer ".length);
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !userData.user?.id || !userData.user.email) return json({ code: "unauthorized", message: "Sessão inválida. Entre novamente." }, 401);
  const asaasApiKey = Deno.env.get("ASAAS_API_KEY");
  if (!asaasApiKey) return json({ code: "asaas_sandbox_not_configured", message: "O Sandbox do Asaas ainda não está conectado." }, 503);

  const { data: membership, error: membershipError } = await admin.from("business_members").select("role").eq("business_id", body.businessId).eq("user_id", userData.user.id).maybeSingle();
  if (membershipError) {
    console.error("billing_membership_lookup_failed", { code: membershipError.code ?? "unknown" });
    return json({ code: "membership_lookup_failed", message: "Não foi possível verificar as permissões deste estabelecimento. Tente novamente em instantes." }, 500);
  }
  if (!membership) return json({ code: "business_membership_required", message: "Sua conta não está vinculada a este estabelecimento." }, 403);
  if (!["owner", "admin"].includes(membership.role)) return json({ code: "billing_role_required", message: "Somente a pessoa proprietária ou administradora pode contratar um plano." }, 403);
  const { data: current, error: subscriptionError } = await admin.from("business_subscriptions")
    .select("id,status,cancel_at_period_end,current_period_ends_at,trial_ends_at")
    .eq("business_id", body.businessId).in("status", ["trial", "active", "past_due"]).limit(1).maybeSingle();
  if (subscriptionError) {
    logDatabaseFailure("subscription_lookup", subscriptionError);
    return json({ code: "subscription_lookup_failed", message: "Não foi possível consultar a assinatura atual. Tente novamente." }, 500);
  }
  if (current?.cancel_at_period_end) {
    const paidThrough = current.status === "trial" && current.trial_ends_at ? current.trial_ends_at : current.current_period_ends_at;
    if (paidThrough && Date.parse(paidThrough) <= Date.now()) {
      const { error: finalizeError } = await admin.from("business_subscriptions").update({
        status: "canceled", canceled_at: new Date().toISOString(),
      }).eq("id", current.id).eq("business_id", body.businessId);
      if (finalizeError) {
        logDatabaseFailure("finalize_expired_cancellation", finalizeError);
        return json({ code: "subscription_finalize_failed", message: "Não foi possível concluir o encerramento anterior. Tente novamente." }, 500);
      }
    } else {
      return json({ code: "subscription_exists", message: "A assinatura permanece válida até o fim do período pago." }, 409);
    }
  } else if (current) return json({ code: "subscription_exists", message: "Este estabelecimento já possui uma avaliação ou assinatura em andamento." }, 409);
  const { data: plan, error: planError } = await admin.from("subscription_plans").select("code,name,amount_cents").eq("code", body.planCode).eq("is_active", true).maybeSingle();
  if (planError) {
    logDatabaseFailure("plan_lookup", planError);
    return json({ code: "plan_lookup_failed", message: "Não foi possível consultar o catálogo de planos. Tente novamente." }, 500);
  }
  if (!plan) return json({ code: "plan_unavailable", message: "Este plano não está disponível no momento." }, 404);
  const { data: business, error: businessError } = await admin.from("businesses").select("id,name").eq("id", body.businessId).maybeSingle();
  if (businessError) {
    logDatabaseFailure("business_lookup", businessError);
    return json({ code: "business_lookup_failed", message: "Não foi possível consultar o estabelecimento. Tente novamente." }, 500);
  }
  if (!business) return json({ code: "business_not_found", message: "Estabelecimento não encontrado." }, 404);

  if (typeof body.taxId !== "string" || !isValidBrazilianTaxId(body.taxId)) {
    return json({ code: "invalid_tax_id", message: "Informe um CPF ou CNPJ válido do responsável financeiro." }, 400);
  }
  const normalizedTaxId = normalizeTaxId(body.taxId);
  const { error: taxIdStoreError } = await admin.rpc("billing_store_tax_id", {
    target_business_id: business.id, tax_id: normalizedTaxId,
  });
  if (taxIdStoreError) {
    logDatabaseFailure("billing_tax_id_store", taxIdStoreError);
    return json({ code: "billing_tax_id_store_failed", message: "Não foi possível proteger os dados do responsável financeiro. Tente novamente." }, 500);
  }

  const externalReference = "zorvia-" + business.id + "-" + crypto.randomUUID();
  const { data: session, error: sessionError } = await admin.from("billing_checkout_sessions").insert({ business_id: business.id, created_by: userData.user.id, plan_code: plan.code, payment_method: body.paymentMethod, status: "creating", amount_cents: plan.amount_cents, external_reference: externalReference }).select("id").single();
  if (sessionError) {
    if (sessionError.code === "23505") return json({ code: "checkout_already_open", message: "Já existe uma tentativa de pagamento em andamento para este estabelecimento. Atualize a página ou procure o suporte." }, 409);
    logDatabaseFailure("checkout_session_insert", sessionError);
    return json({ code: "checkout_session_create_failed", message: "Não foi possível preparar a sessão de checkout. Tente novamente." }, 500);
  }
  if (!session) {
    console.error("billing_checkout_database_error", { operation: "checkout_session_insert", code: "empty_result" });
    return json({ code: "checkout_session_create_failed", message: "Não foi possível preparar a sessão de checkout. Tente novamente." }, 500);
  }

  try {
    let customerId: string | null = null;
    let providerCheckoutId: string | null = null;
    let providerSubscriptionId: string | null = null;
    let providerPaymentId: string | null = null;
    let checkoutUrl: string | null = null;
    let expiresAt: string | null = null;
    if (body.paymentMethod === "credit_card") {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().replace("T", " ").slice(0, 19);
      const checkoutPayload = buildCardCheckoutPayload({
        externalReference, businessName: business.name, email: userData.user.email,
        planName: plan.name, amountCents: Number(plan.amount_cents), nextDueDate: tomorrow,
      });
      const checkout = await asaasRequest("/checkouts", asaasApiKey, "card_checkout_create", {
        method: "POST", body: JSON.stringify(checkoutPayload),
      });
      providerCheckoutId = typeof checkout.id === "string" ? checkout.id : null;
      checkoutUrl = typeof checkout.link === "string" ? checkout.link : null;
      if (!checkoutUrl) throw new Error("asaas_checkout_link_missing");
      expiresAt = new Date(Date.now() + 60 * 60000).toISOString();
    } else {
      const customerSearch = await asaasRequest("/customers?externalReference=" + encodeURIComponent(business.id) + "&limit=1", asaasApiKey, "boleto_customer_lookup");
      const existingCustomers = Array.isArray(customerSearch.data) ? customerSearch.data as Record<string, unknown>[] : [];
      if (typeof existingCustomers[0]?.id === "string") customerId = String(existingCustomers[0].id);
      const customerPayload = buildBoletoCustomerPayload({
        businessName: business.name, email: userData.user.email,
        businessId: business.id, taxId: normalizedTaxId!,
      });
      if (!customerId) {
        const customer = await asaasRequest("/customers", asaasApiKey, "boleto_customer_create", {
          method: "POST", body: JSON.stringify(customerPayload),
        });
        customerId = typeof customer.id === "string" ? customer.id : null;
      } else {
        await asaasRequest("/customers/" + encodeURIComponent(customerId), asaasApiKey, "boleto_customer_update", {
          method: "PUT", body: JSON.stringify({ cpfCnpj: customerPayload.cpfCnpj }),
        });
      }
      if (!customerId) throw new Error("asaas_customer_id_missing");
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const subscription = await asaasRequest("/subscriptions", asaasApiKey, "boleto_subscription_create", { method: "POST", body: JSON.stringify({
        customer: customerId, billingType: "BOLETO", nextDueDate: tomorrow, value: Number(plan.amount_cents) / 100,
        cycle: "MONTHLY", description: "ZORVIA " + plan.name + " — assinatura mensal", externalReference,
      }) });
      providerSubscriptionId = typeof subscription.id === "string" ? subscription.id : null;
      if (!providerSubscriptionId) throw new Error("asaas_subscription_id_missing");
      const payments = await asaasRequest("/subscriptions/" + encodeURIComponent(providerSubscriptionId) + "/payments?limit=1", asaasApiKey, "boleto_first_payment_lookup");
      const firstPayment = Array.isArray(payments.data) ? payments.data[0] as Record<string, unknown> | undefined : undefined;
      providerPaymentId = typeof firstPayment?.id === "string" ? firstPayment.id : null;
      checkoutUrl = typeof firstPayment?.invoiceUrl === "string" ? firstPayment.invoiceUrl : null;
      if (!checkoutUrl) {
        await admin.from("billing_checkout_sessions").update({ status: "pending", provider_customer_id: customerId, provider_subscription_id: providerSubscriptionId, provider_payment_id: providerPaymentId }).eq("id", session.id);
        return json({ status: "pending", message: "A assinatura foi preparada no Sandbox. A primeira fatura ainda está sendo gerada; atualize em instantes." }, 202);
      }
    }
    const { error: updateError } = await admin.from("billing_checkout_sessions").update({
      status: "pending", provider_customer_id: customerId, provider_checkout_id: providerCheckoutId,
      provider_subscription_id: providerSubscriptionId, provider_payment_id: providerPaymentId, checkout_url: checkoutUrl, expires_at: expiresAt,
    }).eq("id", session.id);
    if (updateError) {
      logDatabaseFailure("checkout_session_update", updateError);
      return json({ code: "checkout_session_persist_failed", message: "O checkout foi preparado, mas não foi possível salvar os dados da sessão. Entre em contato com o suporte antes de tentar novamente." }, 500);
    }
    return json({ status: "pending", checkoutUrl, expiresAt });
  } catch (providerError) {
    const providerFailure = providerError instanceof AsaasApiError ? providerError : null;
    const errorCode = providerFailure
      ? "asaas_" + providerFailure.status + "_" + providerFailure.providerCode
      : providerError instanceof Error ? providerError.message.slice(0, 80) : "asaas_checkout_failed";
    const { error: failureUpdateError } = await admin.from("billing_checkout_sessions").update({ status: "failed", error_code: errorCode }).eq("id", session.id);
    if (failureUpdateError) logDatabaseFailure("checkout_session_failure_update", failureUpdateError);
    console.error("billing_checkout_provider_error", {
      operation: providerFailure?.operation ?? "checkout_response",
      status: providerFailure?.status ?? null,
      code: providerFailure?.providerCode ?? errorCode,
      description: providerFailure?.description ?? "Falha interna ao processar a resposta do Asaas.",
    });
    return json({ code: "asaas_checkout_failed", message: "Não foi possível criar o checkout no Sandbox do Asaas. Nenhuma confirmação de pagamento foi recebida." }, 502);
  }
});
