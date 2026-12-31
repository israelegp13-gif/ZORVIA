import { isValidWebhookToken, mapAsaasBillingEvent, parseZorviaExternalReference } from "./webhook.ts";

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

Deno.test("confirmação e recebimento ativam assinatura", () => {
  for (const event of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]) {
    const action = mapAsaasBillingEvent(event);
    if (!action.activate || action.sessionStatus !== "paid" || action.subscriptionStatus !== "active") throw new Error(event + " não ativa");
  }
});

Deno.test("vencido, cancelado, estornado e falha têm transições distintas", () => {
  const overdue = mapAsaasBillingEvent("PAYMENT_OVERDUE");
  if (overdue.sessionStatus !== "pending" || overdue.subscriptionStatus !== "past_due") throw new Error("vencimento incorreto");
  for (const event of ["PAYMENT_DELETED", "PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]) {
    const action = mapAsaasBillingEvent(event);
    if (action.sessionStatus !== "canceled" || action.subscriptionStatus !== "canceled") throw new Error(event + " incorreto");
  }
  for (const event of ["PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS"]) {
    const action = mapAsaasBillingEvent(event);
    if (action.sessionStatus !== "failed" || action.subscriptionStatus !== "past_due") throw new Error(event + " incorreto");
  }
});

Deno.test("eventos fora do escopo são ignorados", () => {
  if (!mapAsaasBillingEvent("PAYMENT_CREATED").ignored) throw new Error("evento não suportado processado");
});
