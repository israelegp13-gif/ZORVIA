import { resolveBillingAssociation, externalReferenceBelongsToBusiness, isValidWebhookToken, mapAsaasBillingEvent, parseZorviaExternalReference, shouldReclaimWebhookEvent } from "./webhook.ts";

Deno.test("autenticação exige token configurado e compara sem revelar o valor", () => {
  const token = "sandbox-webhook-token-with-more-than-32-characters";
  if (!isValidWebhookToken(token, token)) throw new Error("token válido recusado");
  if (isValidWebhookToken("wrong-token-with-more-than-32-characters", token)) throw new Error("token incorreto aceito");
  if (isValidWebhookToken(token, undefined)) throw new Error("token aceito sem segredo configurado");
  if (isValidWebhookToken("short", token)) throw new Error("token curto aceito");
});

Deno.test("referência externa identifica somente o tenant embutido e exige formato ZORVIA", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const parsed = parseZorviaExternalReference("zorvia-" + businessId + "-9da081df-6b55-4411-a2cf-5864b989553b");
  if (parsed?.businessId !== businessId) throw new Error("tenant não identificado");
  if (parseZorviaExternalReference("zorvia-" + businessId + "-invalid")) throw new Error("referência inválida aceita");
  if (parseZorviaExternalReference("other-" + businessId)) throw new Error("referência externa de outro sistema aceita");
});

Deno.test("payload real do Checkout Asaas associa por checkout.id e confirma pagamento", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const checkoutId = "3353911c-e82f-4a7d-898a-d942bc3cb11a";
  const payload = {
    id: "evt_checkout_paid_sandbox",
    event: "CHECKOUT_PAID",
    checkout: { id: checkoutId, status: "PAID", billingTypes: ["CREDIT_CARD"], chargeTypes: ["RECURRENT"] },
  };
  const candidate = {
    id: "aa6854d7-ab31-4f3e-9f5c-22bc44a790a0",
    business_id: businessId,
    external_reference: "zorvia-" + businessId + "-5373f676-a967-49c1-910e-65c13fc6c755",
    provider_checkout_id: checkoutId,
    provider_payment_id: null,
    provider_subscription_id: null,
  };
  const association = resolveBillingAssociation([candidate], { checkoutId: payload.checkout.id });
  const action = mapAsaasBillingEvent(payload.event);
  if (association?.id !== candidate.id) throw new Error("checkout.id não associou a sessão exata");
  if (!action.activate || action.sessionStatus !== "paid") throw new Error("CHECKOUT_PAID não ativa");
});

Deno.test("PAYMENT_CONFIRMED sem externalReference nem IDs persistidos não pode ser associado ao checkout", () => {
  const candidate = {
    id: "aa6854d7-ab31-4f3e-9f5c-22bc44a790a0",
    business_id: "801e5c61-fc40-47c6-89ba-96047db57a8b",
    external_reference: "zorvia-801e5c61-fc40-47c6-89ba-96047db57a8b-5373f676-a967-49c1-910e-65c13fc6c755",
    provider_checkout_id: "3353911c-e82f-4a7d-898a-d942bc3cb11a",
    provider_payment_id: null,
    provider_subscription_id: null,
  };
  const paymentEvent = { id: "evt_payment_confirmed", event: "PAYMENT_CONFIRMED", payment: { id: "pay_0_e8t5crsflicsr9" } };
  const association = resolveBillingAssociation([candidate], { paymentId: paymentEvent.payment.id });
  if (association !== null) throw new Error("payment.id não pode ser confundido com checkout.id");
});

Deno.test("cancelamento e expiração do Checkout não ativam assinatura", () => {
  const canceled = mapAsaasBillingEvent("CHECKOUT_CANCELED");
  const expired = mapAsaasBillingEvent("CHECKOUT_EXPIRED");
  if (canceled.sessionStatus !== "canceled" || canceled.activate) throw new Error("CHECKOUT_CANCELED incorreto");
  if (expired.sessionStatus !== "expired" || expired.activate) throw new Error("CHECKOUT_EXPIRED incorreto");
});

Deno.test("confirmação e recebimento ativam assinatura", () => {
  for (const event of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]) {
    const action = mapAsaasBillingEvent(event);
    if (!action.activate || action.sessionStatus !== "paid" || action.subscriptionStatus !== "active") throw new Error(event + " não ativa");
  }
});

Deno.test("vencido, cancelado, estornado e falha têm transições distintas", () => {
  const overdue = mapAsaasBillingEvent("PAYMENT_OVERDUE");
  if (overdue.sessionStatus !== "pending" || overdue.subscriptionStatus !== "past_due") throw new Error("vencimento incorreto");
  const deleted = mapAsaasBillingEvent("PAYMENT_DELETED");
  if (deleted.sessionStatus !== "canceled" || deleted.subscriptionStatus !== null) throw new Error("remoção individual de cobrança não pode cancelar a recorrência");
  for (const event of ["PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED"]) {
    const action = mapAsaasBillingEvent(event);
    if (action.sessionStatus !== "refunded" || action.subscriptionStatus !== "past_due") throw new Error(event + " incorreto");
  }
  for (const event of ["PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE", "PAYMENT_AWAITING_CHARGEBACK_REVERSAL"]) {
    const chargeback = mapAsaasBillingEvent(event);
    if (chargeback.sessionStatus !== null || chargeback.subscriptionStatus !== "past_due") throw new Error(event + " incorreto");
  }
  const failed = mapAsaasBillingEvent("PAYMENT_FAILED");
  if (failed.sessionStatus !== "failed" || failed.subscriptionStatus !== "past_due") throw new Error("falha de pagamento incorreta");
  const inactivated = mapAsaasBillingEvent("SUBSCRIPTION_INACTIVATED");
  if (inactivated.subscriptionStatus !== null || inactivated.sessionStatus !== null) throw new Error("pausa externa não deve encerrar imediatamente o acesso local");
  const deletedSubscription = mapAsaasBillingEvent("SUBSCRIPTION_DELETED");
  if (deletedSubscription.subscriptionStatus !== "canceled") throw new Error("remoção externa deve encerrar a assinatura");
  for (const event of ["PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS"]) {
    const action = mapAsaasBillingEvent(event);
    if (action.sessionStatus !== "failed" || action.subscriptionStatus !== "past_due") throw new Error(event + " incorreto");
  }
});

Deno.test("eventos fora do escopo são ignorados", () => {
  if (!mapAsaasBillingEvent("PAYMENT_CREATED").ignored) throw new Error("evento não suportado processado");
});

Deno.test("reenvio só recupera falhas ou processamento abandonado", () => {
  const now = Date.parse("2026-12-31T18:00:00.000Z");
  if (!shouldReclaimWebhookEvent("failed", "2026-12-31T17:59:59.000Z", now)) throw new Error("falha não recuperável");
  if (!shouldReclaimWebhookEvent("processing", "2026-12-31T17:54:59.000Z", now)) throw new Error("processamento abandonado não recuperável");
  if (shouldReclaimWebhookEvent("processing", "2026-12-31T17:59:59.000Z", now)) throw new Error("processamento em andamento reivindicado");
  if (shouldReclaimWebhookEvent("processed", "2026-12-31T17:00:00.000Z", now)) throw new Error("evento concluído seria repetido");
});

Deno.test("referência de outro estabelecimento não pode ser associada ao tenant consultado", () => {
  const reference = "zorvia-801e5c61-fc40-47c6-89ba-96047db57a8b-9da081df-6b55-4411-a2cf-5864b989553b";
  if (!externalReferenceBelongsToBusiness(reference, "801e5c61-fc40-47c6-89ba-96047db57a8b")) throw new Error("tenant correto recusado");
  if (externalReferenceBelongsToBusiness(reference, "901e5c61-fc40-47c6-89ba-96047db57a8b")) throw new Error("referência cruzada aceita");
});


Deno.test("associação resolve checkout, pagamento e assinatura por identificador exato", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const candidate = {
    id: "session-a", business_id: businessId,
    external_reference: "zorvia-" + businessId + "-9da081df-6b55-4411-a2cf-5864b989553b",
    provider_checkout_id: "chk_123", provider_payment_id: "pay_123",
    provider_subscription_id: "sub_123",
  };
  for (const identifiers of [
    { checkoutId: "chk_123" },
    { paymentId: "pay_123" },
    { subscriptionId: "sub_123" },
    { externalReference: candidate.external_reference },
  ]) {
    if (resolveBillingAssociation([candidate], identifiers)?.id !== candidate.id) throw new Error("identificador exato não associado");
  }
  if (resolveBillingAssociation([candidate], { checkoutId: "chk_other" })) throw new Error("checkout aproximado associado");
  if (resolveBillingAssociation([candidate], { paymentId: "pay_other" })) throw new Error("pagamento aproximado associado");
  if (resolveBillingAssociation([candidate], { subscriptionId: "sub_other" })) throw new Error("assinatura aproximada associada");
});

Deno.test("associação exige coerência entre externalReference, business_id e ids", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const otherBusinessId = "901e5c61-fc40-47c6-89ba-96047db57a8b";
  const candidate = {
    id: "session-a", business_id: businessId,
    external_reference: "zorvia-" + businessId + "-9da081df-6b55-4411-a2cf-5864b989553b",
    provider_checkout_id: "chk_123", provider_payment_id: "pay_123",
    provider_subscription_id: "sub_123",
  };
  if (resolveBillingAssociation([candidate], { businessId: otherBusinessId, externalReference: candidate.external_reference })) throw new Error("tenant divergente aceito");
  if (resolveBillingAssociation([candidate], { businessId, checkoutId: "chk_123", paymentId: "pay_other" })) throw new Error("ids conflitantes aceitos");
  const duplicate = { ...candidate, id: "session-b" };
  if (resolveBillingAssociation([candidate, duplicate], { checkoutId: "chk_123" })) throw new Error("associação ambígua aceita");
});


Deno.test("PAYMENT_CONFIRMED associa por externalReference e PAYMENT_DELETED/SUBSCRIPTION_DELETED por IDs persistidos", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const candidate = {
    id: "session-a", business_id: businessId,
    external_reference: "zorvia-" + businessId + "-9da081df-6b55-4411-a2cf-5864b989553b",
    provider_checkout_id: "chk_123", provider_payment_id: null,
    provider_subscription_id: null,
  };
  const confirmed = mapAsaasBillingEvent("PAYMENT_CONFIRMED");
  if (!confirmed.activate || resolveBillingAssociation([candidate], {
    externalReference: candidate.external_reference, paymentId: "pay_new", subscriptionId: "sub_new",
  })?.id !== candidate.id) throw new Error("PAYMENT_CONFIRMED não associa a sessão por referência exata");
  const persisted = { ...candidate, provider_payment_id: "pay_new", provider_subscription_id: "sub_new" };
  const deletedPayment = mapAsaasBillingEvent("PAYMENT_DELETED");
  if (deletedPayment.sessionStatus !== "canceled" || resolveBillingAssociation([persisted], { paymentId: "pay_new" })?.id !== persisted.id) {
    throw new Error("PAYMENT_DELETED não associa pelo payment id persistido");
  }
  const deletedSubscription = mapAsaasBillingEvent("SUBSCRIPTION_DELETED");
  if (deletedSubscription.subscriptionStatus !== "canceled" || resolveBillingAssociation([persisted], { subscriptionId: "sub_new" })?.id !== persisted.id) {
    throw new Error("SUBSCRIPTION_DELETED não associa pelo subscription id persistido");
  }
});

Deno.test("externalReference não pode sobrepor ID que aponta para outra sessão ou tenant", () => {
  const businessId = "801e5c61-fc40-47c6-89ba-96047db57a8b";
  const otherBusinessId = "901e5c61-fc40-47c6-89ba-96047db57a8b";
  const first = {
    id: "session-a", business_id: businessId,
    external_reference: "zorvia-" + businessId + "-9da081df-6b55-4411-a2cf-5864b989553b",
    provider_checkout_id: "chk_a", provider_payment_id: null, provider_subscription_id: null,
  };
  const second = {
    id: "session-b", business_id: otherBusinessId,
    external_reference: "zorvia-" + otherBusinessId + "-9da081df-6b55-4411-a2cf-5864b989553b",
    provider_checkout_id: "chk_b", provider_payment_id: "pay_conflict", provider_subscription_id: null,
  };
  if (resolveBillingAssociation([first, second], {
    externalReference: first.external_reference, paymentId: "pay_conflict",
  })) throw new Error("ID de outro tenant sobrepôs a referência externa");
});
