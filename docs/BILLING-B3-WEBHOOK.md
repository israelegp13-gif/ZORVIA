# Billing B3 — Webhook Asaas

## Endpoint Sandbox

`https://zorvia-billing-webhook.israel-egp13.workers.dev/api/webhooks/asaas`

O Worker dedicado encaminha o POST ao Supabase Edge Function `billing-webhook`. Ele não armazena nem registra o token; apenas encaminha o header `asaas-access-token`. A Edge Function valida o valor usando o segredo `ASAAS_WEBHOOK_TOKEN` configurado em Edge Function Secrets.

## Configuração segura

1. No Supabase Dashboard do projeto ZORVIA, abra **Edge Functions → Secrets**.
2. Cadastre `ASAAS_WEBHOOK_TOKEN` com o valor gerado no painel Sandbox do Asaas. Não reutilize a API Key do Asaas.
3. No painel Sandbox do Asaas, abra **Menu do usuário → Integrações → Webhooks → Criar Webhook**.
4. Preencha a URL acima, versão API `3`, habilitado, fila não interrompida, envio `SEQUENTIALLY` e o mesmo token no campo Token de autenticação.
5. Selecione os eventos:
   - `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`
   - `PAYMENT_DELETED`, `PAYMENT_REFUNDED`, `PAYMENT_PARTIALLY_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`
   - `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED`, `PAYMENT_REPROVED_BY_RISK_ANALYSIS`
   - `SUBSCRIPTION_INACTIVATED`, `SUBSCRIPTION_DELETED`
6. Salve e faça o teste de entrega pelo próprio Sandbox. Consulte **Menu do usuário → Integrações → Logs de Webhooks**.

O token deve ter entre 32 e 255 caracteres, sem espaços, e nunca deve ser compartilhado no chat, em commits ou logs.

## Segurança e processamento

- Idempotência pela chave única `event_id` em `billing_webhook_events`.
- A referência `zorvia-{business_uuid}-{checkout_uuid}` deve corresponder ao mesmo `business_id` da sessão. Se o evento de assinatura não trouxer referência, a associação usa o ID Asaas único da sessão.
- Eventos não suportados ou sem sessão correspondente são registrados como ignorados.
- O inbox armazena metadados operacionais, não o payload bruto nem dados do pagador.
- A confirmação/recebimento ativa a assinatura; atraso marca `past_due`; cobrança removida marca apenas a sessão como cancelada (não encerra a recorrência); estorno marca a sessão como `refunded` e a assinatura como `past_due`; somente eventos de remoção/inativação da assinatura encerram a recorrência; falha de captura/reprovação marca sessão `failed` e assinatura `past_due`.
- O Worker dedicado valida método, tipo e tamanho do corpo, não registra o token e encaminha somente o conteúdo necessário.
