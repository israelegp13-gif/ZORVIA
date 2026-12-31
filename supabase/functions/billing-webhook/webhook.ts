export type BillingEventAction = {
  sessionStatus: "paid" | "pending" | "canceled" | "failed" | null;
  subscriptionStatus: "active" | "past_due" | "canceled" | null;
  activate: boolean;
  ignored: boolean;
};

const eventActions: Record<string, BillingEventAction> = {
  PAYMENT_CONFIRMED: { sessionStatus: "paid", subscriptionStatus: "active", activate: true, ignored: false },
  PAYMENT_RECEIVED: { sessionStatus: "paid", subscriptionStatus: "active", activate: true, ignored: false },
  PAYMENT_OVERDUE: { sessionStatus: "pending", subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_DELETED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
  PAYMENT_REFUNDED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
  PAYMENT_PARTIALLY_REFUNDED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
  PAYMENT_CHARGEBACK_REQUESTED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
  PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: { sessionStatus: "failed", subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_REPROVED_BY_RISK_ANALYSIS: { sessionStatus: "failed", subscriptionStatus: "past_due", activate: false, ignored: false },
  SUBSCRIPTION_INACTIVATED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
  SUBSCRIPTION_DELETED: { sessionStatus: "canceled", subscriptionStatus: "canceled", activate: false, ignored: false },
};

export function mapAsaasBillingEvent(eventType: string): BillingEventAction {
  return eventActions[eventType] ?? {
    sessionStatus: null, subscriptionStatus: null, activate: false, ignored: true,
  };
}

export function parseZorviaExternalReference(value: unknown): { businessId: string } | null {
  if (typeof value !== "string") return null;
  const match = /^zorvia-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})-[0-9a-f-]{36}$/i.exec(value);
  return match ? { businessId: match[1].toLowerCase() } : null;
}

export function isValidWebhookToken(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected || expected.length < 32 || expected.length > 255 || /\\s/.test(expected)) return false;
  const a = new TextEncoder().encode(received);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function externalReferenceBelongsToBusiness(reference: unknown, businessId: string): boolean {
  return parseZorviaExternalReference(reference)?.businessId === businessId.toLowerCase();
}

export function externalReferenceBelongsToBusiness(reference: unknown, businessId: string): boolean {
  return parseZorviaExternalReference(reference)?.businessId === businessId.toLowerCase();
}

export function shouldReclaimWebhookEvent(status: string, updatedAt: string, now = Date.now()): boolean {
  if (status === "failed") return true;
  if (status !== "processing") return false;
  return Date.parse(updatedAt) <= now - 5 * 60_000;
}
