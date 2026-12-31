export function normalizeTaxId(value: string): string {
  return value.replace(/\D/g, "").slice(0, 14);
}

export function isValidBrazilianTaxId(value: string): boolean {
  const digits = normalizeTaxId(value);
  if (/^(\d)\1+$/.test(digits)) return false;
  const digit = (base: string, weights: number[]) => {
    const sum = [...base].reduce((total, char, index) => total + Number(char) * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  if (digits.length === 11) {
    const first = digit(digits.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const second = digit(digits.slice(0, 9) + first, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return digits === digits.slice(0, 9) + first + second;
  }
  if (digits.length === 14) {
    const first = digit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const second = digit(digits.slice(0, 12) + first, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return digits === digits.slice(0, 12) + first + second;
  }
  return false;
}

export function buildCardCheckoutPayload(input: {
  externalReference: string; businessName: string; email: string; planName: string;
  amountCents: number; nextDueDate: string; taxId: string;
}) {
  return {
    billingTypes: ["CREDIT_CARD"],
    chargeTypes: ["RECURRENT"],
    minutesToExpire: 60,
    externalReference: input.externalReference,
    customerData: { name: input.businessName, email: input.email, cpfCnpj: normalizeTaxId(input.taxId) },
    callback: {
      successUrl: "https://zorvia.israel-egp13.workers.dev/app?billing=return",
      cancelUrl: "https://zorvia.israel-egp13.workers.dev/app?billing=cancelled",
      expiredUrl: "https://zorvia.israel-egp13.workers.dev/app?billing=expired",
    },
    items: [{
      name: "ZORVIA " + input.planName,
      description: "Assinatura mensal da plataforma ZORVIA",
      quantity: 1,
      value: input.amountCents / 100,
    }],
    subscription: { cycle: "MONTHLY", nextDueDate: input.nextDueDate },
  };
}

export function buildBoletoCustomerPayload(input: {
  businessName: string; email: string; businessId: string; taxId: string;
}) {
  return {
    name: input.businessName,
    email: input.email,
    cpfCnpj: normalizeTaxId(input.taxId),
    externalReference: input.businessId,
  };
}

export function sanitizeAsaasDescription(value: string, sensitiveValues: string[] = []): string {
  let safe = value
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[documento]")
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[documento]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/(access[_-]?token|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redigido]");
  for (const secret of sensitiveValues.filter((item) => item.length >= 3)) {
    safe = safe.replaceAll(secret, "[dado protegido]");
  }
  return safe.replace(/\b\d{8,15}\b/g, "[número protegido]").slice(0, 300);
}

export class AsaasApiError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number,
    readonly providerCode: string,
    readonly description: string,
  ) {
    super(providerCode || "asaas_http_" + status);
    this.name = "AsaasApiError";
  }
}

export function toAsaasApiError(operation: string, status: number, payload: {
  errors?: { code?: string; description?: string }[];
}, sensitiveValues: string[] = []): AsaasApiError {
  const first = payload.errors?.[0];
  return new AsaasApiError(
    operation,
    status,
    (first?.code || "asaas_http_" + status).slice(0, 80),
    sanitizeAsaasDescription(first?.description || "Sem descrição retornada pelo Asaas.", sensitiveValues),
  );
}
