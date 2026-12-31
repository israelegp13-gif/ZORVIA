import {
  AsaasApiError, buildBoletoCustomerPayload, buildCardCheckoutPayload,
  isValidBrazilianTaxId, normalizeTaxId, toAsaasApiError,
} from "./billing.ts";

Deno.test("valida CPF e CNPJ pelo dígito verificador", () => {
  if (!isValidBrazilianTaxId("529.982.247-25")) throw new Error("CPF válido recusado");
  if (!isValidBrazilianTaxId("11.222.333/0001-81")) throw new Error("CNPJ válido recusado");
  if (isValidBrazilianTaxId("111.111.111-11")) throw new Error("CPF repetido aceito");
  if (isValidBrazilianTaxId("123")) throw new Error("documento curto aceito");
  if (isValidBrazilianTaxId("529982247250000")) throw new Error("documento longo aceito");
});

Deno.test("normaliza documento antes de enviar ao provedor", () => {
  if (normalizeTaxId("11.222.333/0001-81") !== "11222333000181") throw new Error("normalização incorreta");
});

Deno.test("checkout de cartão mantém contrato de recorrência", () => {
  const payload = buildCardCheckoutPayload({
    externalReference: "test-reference", businessName: "Teste ZORVIA",
    email: "sandbox@example.invalid", planName: "Profissional",
    amountCents: 12900, nextDueDate: "2027-01-01 12:30:45",
  });
  if (payload.billingTypes[0] !== "CREDIT_CARD" || payload.chargeTypes[0] !== "RECURRENT") throw new Error("tipo de cobrança incorreto");
  if (payload.subscription.cycle !== "MONTHLY" || payload.subscription.nextDueDate !== "2027-01-01 12:30:45") throw new Error("assinatura recorrente incompleta");
  if (!payload.callback.successUrl || !payload.callback.cancelUrl || !payload.callback.expiredUrl || payload.items[0].value !== 129) throw new Error("campos obrigatórios ausentes");
  if ("customerData" in payload || "customer" in payload) throw new Error("checkout deve deixar o pagador preencher os dados na página hospedada");
});

Deno.test("cliente de boleto recebe cpfCnpj normalizado", () => {
  const payload = buildBoletoCustomerPayload({
    businessName: "Teste ZORVIA", email: "sandbox@example.invalid",
    businessId: "801e5c61-fc40-47c6-89ba-96047db57a8b", taxId: "11.222.333/0001-81",
  });
  if (payload.cpfCnpj !== "11222333000181") throw new Error("cpfCnpj não enviado");
});

Deno.test("erro Asaas preserva status/código e remove PII da descrição", () => {
  const error = toAsaasApiError("customer_create", 400, {
    errors: [{ code: "invalid_object", description: "CPF 529.982.247-25 e contato teste@example.com inválidos para Israel Teste" }],
  }, ["Israel Teste"]);
  if (!(error instanceof AsaasApiError) || error.status !== 400 || error.providerCode !== "invalid_object") throw new Error("detalhes do erro não preservados");
  if (error.description.includes("529.982.247-25") || error.description.includes("teste@example.com") || error.description.includes("Israel Teste")) throw new Error("PII permaneceu na descrição");
});
