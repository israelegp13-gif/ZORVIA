# ZORVIA — Billing MVP

> Blueprint de produto e implementação. Documento de planejamento; não representa integração, conta de gateway, cobrança ou configuração fiscal já ativa.
>
> Pesquisa de provedores e tarifas conferida em **30/12/2026** nas fontes oficiais linkadas abaixo. Tarifas podem variar por conta, volume, prazo de recebimento, elegibilidade e negociação; confirmar no painel antes de contratar.

## 1. Decisão de produto

### Planos aprovados

| Plano | Preço mensal | Entregas |
|---|---:|---|
| Essencial | **R$ 49,90** | Fidelidade |
| Profissional | **R$ 99,90** | Fidelidade + agenda + QR Code |
| Premium | **R$ 149,90** | Tudo do Profissional + lembretes WhatsApp e reativação, **quando o envio real estiver implementado e habilitado** |

Os preços são armazenados em centavos (4990, 9990 e 14990). O valor efetivamente contratado deve ser salvo como snapshot na assinatura; futuras alterações do catálogo não podem mudar retroativamente uma assinatura existente.

### Trial proposto

- 14 dias, sem exigir cartão.
- O estabelecimento escolhe o plano que deseja experimentar; o trial herda os recursos desse plano.
- Um único trial por estabelecimento, não renovável por recriação de conta ou troca de plano.
- Ao terminar, sem pagamento confirmado, o estado deixa de conceder recursos pagos. A política de bloqueio e tolerância será definida na B4.
- Não criar automaticamente trials para estabelecimentos já existentes: ativação retroativa exige decisão comercial e migração de dados separada.

## 2. Comparativo de provedores no Brasil

### Tarifas públicas verificadas

| Provedor | Cartão | Pix | Recorrência / custo adicional |
|---|---|---|---|
| **Asaas** | Tabela pública padrão: **2,99% + R$ 0,49** por cobrança recebida no crédito à vista. A página também exibe condição promocional de **1,99% + R$ 0,49** por 3 meses; confirmar o preço aplicado à conta. | **R$ 1,99** por Pix recebido; a página exibe **R$ 0,99** como condição promocional por 3 meses. | Assinaturas tradicionais processam cartão automaticamente; para Pix, o fluxo recorrente usa boleto com QR Code Pix, que o cliente paga manualmente a cada ciclo. O débito automático via Pix é um produto separado (Pix Automático), com autorização do pagador e elegibilidade PJ: conta aprovada, sem pendências cadastrais e CNPJ ativo há pelo menos seis meses. A oferta pode ser vinculada a assinaturas via API. Sem mensalidade de plataforma. |
| **Mercado Pago** | A página oficial exibe **4,98% na hora, 4,48% em 14 dias e 2,95% em 30 dias** para checkout online; o FAQ geral da mesma página ainda resume a faixa como 3,98%–4,98%, então confirmar a taxa efetiva no painel. Para assinaturas, conteúdo oficial do MP informa faixa aproximada de **1,5% a 4%** conforme contrato/frequência; não há tarifa única pública universal para API de assinaturas. | Checkout online: **0,99%** por Pix recebido. A documentação da API de Assinaturas descreve cobrança automática com meio salvo, especialmente cartão; não assumir Pix Automático recorrente sem validar o fluxo e a elegibilidade no contrato/conta. | API de Assinaturas com retentativas automáticas, pausa/cancelamento por inadimplência e webhooks. Conta de vendedor verificada e aplicação/credenciais necessárias. |
| **Stripe** | **3,99% + R$ 0,39** por cartão nacional. | **1,19%** por Pix pago, mas a conta brasileira aceita Pix apenas como pagamento único; Pix Automático/recorrente não está disponível. | Stripe Billing acrescenta **0,7% do volume de faturamento recorrente** no modelo pay-as-you-go, além do processamento do Payments. Webhooks e ferramentas robustas de assinatura. |

**Fontes oficiais de preço e recorrência:**

- Asaas — [Preços e taxas](https://www.asaas.com/precos-e-taxas), [Assinaturas](https://docs.asaas.com/docs/assinaturas-recorr%C3%AAncia), [diferença entre Assinaturas e Pix Automático](https://docs.asaas.com/docs/diferen%C3%A7a-entre-pix-autom%C3%A1tico-e-assinaturas-1), [Pix Automático: oferta em assinaturas](https://docs.asaas.com/docs/oferta-autom%C3%A1tica-de-pix-autom%C3%A1tico-em-assinaturas-via-api), [elegibilidade e requisitos do Pix Automático](https://docs.asaas.com/docs/faq-2).
- Mercado Pago — [Checkout e tarifas](https://www.mercadopago.com.br/ferramentas-para-vender/check-out), [Assinaturas API](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview), [taxas de recorrência (faixa informativa)](https://www.mercadopago.com.br/blog/pagamento-recorrente-ou-unico).
- Stripe — [Payments pricing Brasil](https://stripe.com/br/payments/pricing), [Stripe Billing](https://stripe.com/br/billing), [Pix no Brasil](https://support.stripe.com/questions/how-to-enable-pix-as-a-payment-method-in-brazil?locale=pt-BR), [preço do Billing](https://stripe.com/br/billing/subscriptions/pricing), [FAQ oficial sobre a tarifa do Billing](https://support.stripe.com/questions/stripe-invoicing-pricing?locale=pt-BR).

### Custo estimado por assinatura paga no cartão

Valores aproximados usando tarifas públicas padrão, sem antecipação, chargeback, impostos próprios, custos bancários ou descontos negociados:

| Plano | Asaas (2,99% + R$ 0,49) | Stripe (3,99% + R$ 0,39 + Billing 0,7%) |
|---|---:|---:|
| Essencial R$ 49,90 | **R$ 1,98** | **R$ 2,73** |
| Profissional R$ 99,90 | **R$ 3,48** | **R$ 5,08** |
| Premium R$ 149,90 | **R$ 4,97** | **R$ 7,42** |

No Asaas, a tabela pública lista R$ 1,99 por Pix avulso recebido e R$ 1,99 por boleto recebido. Como a recorrência tradicional com QR Code Pix é gerada como boleto, confirmar no painel qual rubrica é aplicada ao ciclo; a documentação consultada não publica uma tarifa única específica para Pix Automático. As taxas exibidas na página podem incluir promoção temporária; não usar a promoção como premissa de margem permanente.

Para Mercado Pago, a faixa de 1,5%–4% para assinaturas é informativa e dependente do contrato. Antes de fechar a conta de margem, solicitar a taxa efetiva para cartão recorrente e confirmar se há tarifa fixa por cobrança.

### Capacidades operacionais

| Critério | Asaas | Mercado Pago | Stripe |
|---|---|---|---|
| Checkout hospedado | Sim, links/checkout e fluxo de assinatura | Sim, checkout de assinatura | Sim, Stripe Checkout |
| Cartão recorrente | Sim | Sim | Sim |
| Pix por cobrança recorrente | Via boleto recorrente com QR Code Pix (pagamento manual); débito automático somente com autorização Pix Automático e conta PJ elegível | Não assumir Pix Automático recorrente; validar modalidade específica na conta/contrato | Não como recorrência Pix no Brasil |
| Pix Automático | Sim, via fluxo separado; exige PJ aprovada, sem pendências e CNPJ ativo há pelo menos 6 meses, além da autorização do pagador | Não assumir sem confirmação contratual/documental | Não disponível para contas brasileiras |
| Webhook | Sim; entrega at-least-once, idempotência obrigatória pelo ID do evento | Sim; confirmar origem, responder 200/201 e consultar recurso; notificações podem repetir | Sim; assinatura do webhook, retries e processamento idempotente |
| Inadimplência | Eventos de cobrança/assinatura; retentativas e conciliação devem ser implementadas conforme meio | Retentativas automáticas; estado pode pausar e depois cancelar; não depender de quantidade fixa | Smart Retries/gestão de falhas disponíveis conforme configuração Billing |
| Cancelamento | API de assinatura/cobranças; cancelar recorrência sem apagar histórico local | API permite pausar/cancelar; cancelamento é definitivo | API permite cancelar imediatamente ou ao fim do período |
| NFS-e do serviço ZORVIA | Recurso de emissão automática de NFS-e por assinatura, após habilitar conta e configurar serviço municipal/dados fiscais | Não foi identificada, nesta pesquisa, uma API oficial de emissão de NFS-e do serviço SaaS do vendedor; prever emissor fiscal separado | Não é emissor municipal de NFS-e do serviço do ZORVIA; Stripe Tax não substitui emissão fiscal municipal |

### Recomendação

**Recomendação inicial: Asaas**, condicionada à validação cadastral e à confirmação das tarifas finais da conta.

Motivos:
1. Cobertura mais alinhada ao Brasil e ao produto: cartão recorrente, Pix por cobrança e Pix Automático com autorização do pagador.
2. A tarifa pública padrão de cartão estimada é inferior à tarifa de processamento Stripe + Billing nos três tickets aprovados.
3. Webhooks cobrem eventos de cobrança, assinatura, Pix Automático e NFS-e; a arquitetura é compatível com sincronização idempotente.
4. Há caminho documentado para NFS-e automática vinculada às cobranças recorrentes, sujeito à habilitação e regras municipais.

**Mercado Pago é a segunda opção** se a taxa efetiva de assinatura negociada for competitiva e a experiência de checkout/conta do público converter melhor. É preciso validar a modalidade Pix recorrente que será efetivamente ofertada e obter a tabela de taxas específica da conta.

**Stripe fica como alternativa de expansão/global**, ou se a flexibilidade do Billing e do ecossistema superar o custo adicional. Para este MVP brasileiro, o adicional de Billing (0,7%) e a indisponibilidade de Pix Automático tornam o custo/fit menos favoráveis.

A escolha final não será codificada na B1: manter o gateway desacoplado e selecionar o provedor apenas na B2, depois de Israel validar conta, taxas e recebimento.

## 3. Cadastro, CNPJ e decisões de Israel

### O que cada provedor exige

- **Asaas:** aceita pessoa física ou jurídica para a conta e cobranças tradicionais. O cadastro solicita CPF/CNPJ, identificação, endereço, telefone e dados bancários/validação; documentos extras podem ser exigidos conforme atividade. **Pix Automático exige conta PJ aprovada, sem pendências cadastrais e CNPJ ativo há pelo menos seis meses**, além da autorização do pagador. Para NFS-e, é necessário habilitar a emissão e configurar os dados fiscais exigidos pelo município, o serviço municipal e o regime tributário. Os campos e credenciais variam conforme a prefeitura.
- **Mercado Pago:** exige conta de vendedor e verificação dos dados pessoais aprovada para criar/alterar planos e assinaturas via API. A Conta Negócio pode aceitar CPF; para conta PJ, preparar CNPJ ativo e documentos do representante. Credenciais de uma aplicação são necessárias para integração.
- **Stripe:** aceita CPF ou CNPJ como ID fiscal; para empresa individual no Brasil, o CNPJ pode ser opcional. Exige nome jurídico correspondente ao documento, conta bancária vinculada à entidade, endereço comercial e telefone de suporte. O representante legal precisa de CPF e residência no Brasil.

Fontes: [Asaas — dados comerciais e tipo de pessoa](https://docs.asaas.com/reference/atualizar-dados-comerciais), [Asaas — configuração fiscal municipal](https://docs.asaas.com/docs/configurar-informacoes-fiscais), [Asaas — NFS-e automática em assinaturas](https://docs.asaas.com/docs/emitir-notas-fiscais-automaticamente-para-assinaturas), [Mercado Pago — pré-requisitos de assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview), [Stripe — requisitos Brasil](https://support.stripe.com/questions/brazil-specific-information-to-open-a-stripe-account?locale=pt-BR).

### O que Israel precisará decidir ou providenciar

1. Definir quem será o titular legal que vende o SaaS: pessoa física ou pessoa jurídica. Não abrir conta em nome de terceiro.
2. Confirmar se já existe CNPJ adequado para a atividade de software/SaaS. CNPJ não é requisito universal para iniciar cadastro nos três provedores, mas é a rota recomendada para separar patrimônio, recebimentos e obrigações fiscais do negócio. Se a escolha for Pix Automático pelo Asaas, o CNPJ precisa estar ativo há pelo menos seis meses e a conta precisa ser PJ elegível; antes disso, o caminho prático é cartão recorrente ou boleto com QR Code Pix pago a cada ciclo.
3. Disponibilizar conta bancária de titularidade compatível com a entidade cadastrada.
4. Confirmar nome comercial/extrato, endereço comercial, e-mail e telefone de suporte.
5. Conversar com contador sobre CNAE, regime tributário, ISS, inscrição municipal e emissão de NFS-e para licenciamento/cessão de uso de software (enquadramento fiscal deve ser validado, não presumido).
6. Escolher se o checkout inicial aceita cartão e Pix tradicional, Pix Automático, ou ambos. A autorização do Pix Automático precisa ser explícita pelo pagador.
7. Aprovar a taxa final do gateway, prazo de liquidação, política de reembolso, chargeback e responsável pelo atendimento financeiro.

**Nota fiscal:** a NFS-e emitida pelo provedor sobre a tarifa dele não é a nota fiscal do ZORVIA para o estabelecimento assinante. A obrigação fiscal do ZORVIA precisa ser definida com contador e emissor habilitado. No Asaas, a emissão automática é configurada por assinatura, mas depende de habilitação da conta, dados fiscais e serviço municipal válido.

## 4. Arquitetura do módulo

### Princípios

- Uma assinatura comercial por estabelecimento (tenant), nunca por usuário individual.
- Preços em centavos e snapshot do preço contratado.
- Catálogo de planos separado do estado da assinatura.
- Gateway isolado por adaptador; nenhuma credencial do provedor no navegador.
- O banco local é a fonte de autorização dos recursos do ZORVIA; o gateway é a fonte de eventos de pagamento.
- Webhooks autenticados, idempotentes, persistidos e processados de forma assíncrona.
- Nunca conceder plano por redirect de checkout: somente confirmação server-to-server validada.
- RLS por business_id; leitura para membros autorizados, mutações apenas por funções server-side privilegiadas com verificação explícita de owner.
- Histórico financeiro e de status é append-only na B3; não apagar evidências de cobrança ou cancelamento.
- Sem cartão no trial de 14 dias.

### Estados locais

| Estado | Significado | Acesso |
|---|---|---|
| trial | Trial de 14 dias vigente | Recursos do plano escolhido durante o trial |
| active | Pagamento/assinatura confirmados e período válido | Recursos do plano |
| past_due | Cobrança vencida ou recusada, aguardando recuperação | Política de tolerância B4; preservar leitura/exportação e impedir novas operações de maior valor |
| canceled | Assinatura encerrada; sem renovação | Acesso limitado de consulta/saída, conforme política B4 |

Estados do gateway não devem ser copiados cegamente: normalizar os eventos para o estado local e manter o estado original do provedor no histórico.

### Planos e entitlements

O servidor decide o acesso por chave de recurso, não por texto ou preço enviado pelo cliente:

| Recurso | Essencial | Profissional | Premium |
|---|:---:|:---:|:---:|
| loyalty | Sim | Sim | Sim |
| appointments | Não | Sim | Sim |
| public_qr | Não | Sim | Sim |
| whatsapp_reminders | Não | Não | Sim* |
| reactivation | Não | Não | Sim* |

* Entitlement comercial reservado ao Premium, mas operacionalmente indisponível até existir envio real, consentimento, provedor e ativação da funcionalidade. A8 apenas prepara a fila/modelos; não envia mensagens.

Não inventar quotas numéricas (ex.: número de profissionais/agendamentos) sem decisão de produto. A B1 implementa limites por entitlement no servidor; quotas quantitativas poderão ser adicionadas quando forem aprovadas.

## 5. Roadmap de entrega

### B1 — Fundação (esta rodada)
- Tabelas subscription_plans e business_subscriptions.
- Seeds dos três planos, valores em centavos e matriz de entitlements.
- Trial de 14 dias sem cartão, iniciado por owner e vinculado ao estabelecimento.
- Estados locais trial, active, past_due, canceled.
- Snapshot de preço e período contratado.
- RLS: planos legíveis por usuários autenticados; assinatura legível somente por membros do tenant; sem escrita direta pelo cliente.
- Funções privadas/servidor para verificar entitlement por estabelecimento.
- Testes pgTAP para estados, trial único, preço, permissões e isolamento entre dois tenants.
- Sem checkout, gateway, credenciais, cobrança ou escrita em dados de produção.

### B2 — Checkout
- Criar sessão de checkout no backend com plano e preço obtidos do banco.
- Checkout hospedado do provedor; não armazenar PAN/CVV.
- Idempotência na criação de cliente/checkout e vínculo com business_id.
- Não ativar assinatura a partir de redirect do navegador.

### B3 — Webhook e ativação
- Endpoint server-side autenticado/validado conforme assinatura ou token do provedor.
- Persistir evento bruto mínimo e ID externo único; processar idempotentemente.
- Consultar o recurso no gateway quando a notificação for apenas um aviso.
- Atualizar assinatura somente após confirmar pagamento/estado no gateway.
- Registrar invoice/cobrança, período pago e trilha de auditoria.

### B4 — Inadimplência e bloqueio gracioso
- Política de retentativas e tolerância configurável, respeitando o gateway.
- past_due sem derrubar dados: leitura, exportação e acesso à tela de cobrança continuam.
- Restringir novas operações que criem valor/uso adicional após período de tolerância aprovado.
- Notificar owner e oferecer regularização/atualização do meio de pagamento.
- Nunca excluir dados do estabelecimento por inadimplência.

### B5 — Tela de assinatura e cancelamento
- Exibir plano atual, valor, ciclo, estado, próxima cobrança, forma de pagamento (sem dados sensíveis) e histórico.
- Troca de plano com regra de pró-rata/virada de ciclo definida comercialmente.
- Cancelamento com confirmação, motivo opcional e escolha entre imediato/fim do período.
- Confirmar cancelamento no provedor e reconciliar webhook.
- Mostrar o que continua disponível após cancelar e permitir reativação como nova contratação quando aplicável.

## 6. Critérios de aceite antes de cobrar clientes

- Provedor escolhido e conta aprovada em nome do titular correto.
- Taxas reais e prazo de liquidação confirmados no painel.
- Política comercial publicada: trial, renovação, upgrade/downgrade, cancelamento, reembolso e inadimplência.
- Termos de uso, privacidade, consentimentos e canal de suporte.
- Emissão de NFS-e e enquadramento fiscal revisados por contador.
- Testes sandbox para pagamento aprovado, recusado, duplicidade de webhook, reembolso, cancelamento, chargeback e retomada.
- Verificação de isolamento entre estabelecimentos e de bloqueio no servidor.
- Nenhum dado de cartão armazenado pelo ZORVIA.

## 7. Fora do escopo da B1

Não criar conta de provedor, não obter credenciais, não gerar checkout, não processar pagamento real, não enviar cobrança, não emitir NFS-e, não aplicar migration remota, não criar UI de assinatura, não bloquear estabelecimentos atuais e não publicar em produção.
