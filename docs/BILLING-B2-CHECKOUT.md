# Billing B2 — checkout Asaas (sandbox)

## Escopo
- Tela autenticada de planos, preços e estado atual da assinatura.
- Trial sem cartão pela RPC start_business_trial da B1.
- Cartão recorrente pela página hospedada Asaas: POST /v3/checkouts com CREDIT_CARD + RECURRENT.
- Boleto recorrente pela API POST /v3/subscriptions; o pagador recebe o link da primeira fatura. O boleto pode oferecer QR Pix conforme a conta/ambiente.
- Edge Function billing-checkout com JWT obrigatório, autorização owner/admin e chave Asaas lida exclusivamente de Deno.env.get("ASAAS_API_KEY").
- A URL de produção não é utilizada: a função fixa a base em https://api-sandbox.asaas.com/v3.

## Segurança e estados
- Nenhum dado de cartão trafega pela ZORVIA; cartão é coletado na página hospedada pelo Asaas.
- Uma sessão de checkout aberta por estabelecimento evita duplicidade concorrente.
- O retorno do checkout não ativa plano; apenas webhook confiável deverá confirmar o pagamento na B3.
- A tabela B2 é somente leitura para authenticated; criação/atualização fica na Edge Function com service role.
- A B1 não bloqueia módulos legados: a B2 só exibe status e não habilita paywall nos módulos existentes.

## Sandbox e limitações
- A integração não foi executada contra o Asaas porque não há chave de Sandbox conectada.
- O QR Pix impresso no boleto de recorrência no Sandbox é demonstrativo e não liquida pagamentos.
- O Checkout hospedado de recorrência aceita cartão de crédito. Boleto recorrente usa a API de Assinaturas, não a página Checkout.
- Webhooks, reconciliação, inadimplência, cancelamento e ativação efetiva pertencem à B3/B4.

## Configuração posterior
1. Criar uma conta Sandbox independente em https://sandbox.asaas.com. Para homologação, o Asaas informa que não é necessário enviar documentos reais; os dados comerciais de teste devem apenas respeitar o formato dos campos. Portanto, um CNPJ real não é pré-requisito para começar os testes.
2. Gerar uma chave API exclusiva do Sandbox na área Integrações. A chave é exibida uma única vez; não a envie pelo chat nem a coloque no Git.
3. Cadastrar ASAAS_API_KEY como secret da Edge Function no Supabase (nunca como VITE_ ou variável pública).
4. Implantar a função e a migration B2 após merge/aprovação.
5. Configurar webhooks na etapa B3 e testar cartão e boleto com dados de teste do Asaas.

## Referências oficiais
- https://docs.asaas.com/docs/checkout-asaas
- https://docs.asaas.com/docs/checkout-com-assinatura-recorrente
- https://docs.asaas.com/docs/criando-uma-assinatura
- https://docs.asaas.com/reference/list-payments-of-a-subscription
- https://docs.asaas.com/docs/what-can-be-tested
