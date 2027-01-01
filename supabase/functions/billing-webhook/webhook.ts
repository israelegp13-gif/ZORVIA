export type BillingEventAction = {
  sessionStatus: "paid" | "pending" | "canceled" | "failed" | "refunded" | "expired" | null;
  subscriptionStatus: "active" | "past_due" | "canceled" | null;
  activate: boolean;
  ignored: boolean;
};

const eventActions: Record<string, BillingEventAction> = {
  PAYMENT_CONFIRMED: { sessionStatus: "paid", subscriptionStatus: "active", activate: true, ignored: false },
  CHECKOUT_PAID: { sessionStatus: "paid", subscriptionStatus: "active", activate: true, ignored: false },
  CHECKOUT_CANCELED: { sessionStatus: "canceled", subscriptionStatus: null, activate: false, ignored: false },
  CHECKOUT_EXPIRED: { sessionStatus: "expired", subscriptionStatus: null, activate: false, ignored: false },
  PAYMENT_RECEIVED: { sessionStatus: "paid", subscriptionStatus: "active", activate: true, ignored: false },
  PAYMENT_OVERDUE: { sessionStatus: "pending", subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_DELETED: { sessionStatus: "canceled", subscriptionStatus: null, activate: false, ignored: false },
  PAYMENT_REFUNDED: { sessionStatus: "refunded", subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_PARTIALLY_REFUNDED: { sessionStatus: "refunded", subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_CHARGEBACK_REQUESTED: { sessionStatus: null, subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_CHARGEBACK_DISPUTE: { sessionStatus: null, subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_AWAITING_CHARGEBACK_REVERSAL: { sessionStatus: null, subscriptionStatus: "past_due", activate: false, ignored: false },
  PAYMENT_FAILED: { sessionStatus: "failed", subscriptionStatus: "past_due", activate: false, ignored: false },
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
  if (!received || !expected || expected.length < 32 || expected.length > 255 || /\s/.test(expected)) return false;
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

export function shouldReclaimWebhookEvent(status: string, updatedAt: string, now = Date.now()): boolean {
  if (status === "failed") return true;
  if (status !== "processing") return false;
  return Date.parse(updatedAt) <= now - 5 * 60_000;
}


export type BillingAssociationCandidate = {
  id: string;
  business_id: string;
  external_reference: string | null;
  provider_checkout_id: string | null;
  provider_payment_id: string | null;
  provider_subscription_id: string | null;
};

export function resolveBillingAssociation(
  candidates: BillingAssociationCandidate[],
  identifiers: { businessId?: string | null; externalReference?: unknown; checkoutId?: string | null; paymentId?: string | null; subscriptionId?: string | null },
): BillingAssociationCandidate | null {
  const reference = parseZorviaExternalReference(identifiers.externalReference);
  const businessId = identifiers.businessId ?? reference?.businessId ?? null;
  if (reference && identifiers.businessId && reference.businessId !== identifiers.businessId.toLowerCase()) return null;
  if (typeof identifiers.externalReference === "string") {
    // If an incoming provider ID independently resolves to another session,
    // never let the externalReference candidate override that contradiction.
    const contradictory = candidates.some((candidate) =>
      candidate.external_reference !== identifiers.externalReference && (
        (identifiers.checkoutId && candidate.provider_checkout_id === identifiers.checkoutId) ||
        (identifiers.paymentId && candidate.provider_payment_id === identifiers.paymentId) ||
        (identifiers.subscriptionId && candidate.provider_subscription_id === identifiers.subscriptionId)
      )
    );
    if (contradictory) return null;
  }
  const matches = candidates.filter((candidate) => {
    if (businessId && candidate.business_id.toLowerCase() !== businessId.toLowerCase()) return false;
    if (typeof identifiers.externalReference === "string" && candidate.external_reference !== identifiers.externalReference) return false;
    const pairs = ([
      [identifiers.checkoutId ?? null, candidate.provider_checkout_id],
      [identifiers.paymentId ?? null, candidate.provider_payment_id],
      [identifiers.subscriptionId ?? null, candidate.provider_subscription_id],
    ] as [string | null, string | null][]).filter(([incoming]) => incoming !== null);
    if (typeof identifiers.externalReference === "string") {
      if (candidate.external_reference !== identifiers.externalReference) return false;
      // externalReference is authoritative for the session. Newly issued Asaas
      // ids may not have been persisted yet; existing ids must never conflict.
      return pairs.every(([incoming, stored]) => stored === null || stored === incoming);
    }
    return pairs.length > 0 && pairs.every(([incoming, stored]) => stored !== null && stored === incoming);
  });
  const unique = new Map(matches.map((candidate) => [candidate.id, candidate]));
  return unique.size === 1 ? [...unique.values()][0] : null;
}
