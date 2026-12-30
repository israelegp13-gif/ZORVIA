# ZORVIA — Laço Digital (nome provisório) — Blueprint MVP

**Nome de trabalho:** Laço Digital, uma experiência proprietária ZORVIA de reconhecimento e indicação. Nome comercial sujeito à validação de marca; não reproduz nomes, textos ou interfaces de terceiros.

**Status:** blueprint para implementação faseada. E1 é a fundação de dados, segurança e limites. Este documento não ativa campanhas, não cria envelopes para clientes, não aplica migrations e não publica funcionalidades.

**Base técnica auditada:** `main` em `d25806a5eb1a4c13cea1bf302bea7da5e8768f4b`; schema Supabase consultado em 30/12/2026. O checkout B2 no PR #46 está fora do escopo desta iniciativa.

## 1. Proposta de valor

Transformar um gesto de reconhecimento em dois relacionamentos: a cliente atual recebe um mimo associado a um atendimento pago e pode compartilhar um convite único com uma amiga; a amiga agenda um primeiro atendimento real, passa a integrar o CRM e pode aderir ao programa de fidelidade.

Princípios:
- O mimo é um benefício adicional, nunca desconto, abatimento, crédito em dinheiro ou redução do preço do serviço.
- Cada mimo é condicionado à realização de um serviço ativo e pago do estabelecimento.
- A agenda existente é a fonte de verdade para disponibilidade e reserva. Não inventar horários, criar reservas paralelas ou prometer um slot que não foi confirmado.
- O convite da amiga é individual, opaco, de uso único e armazenado somente como hash.
- Campanhas, envelopes, clientes, vouchers, agenda e métricas sempre pertencem ao mesmo `business_id`.
- Consentimento de fidelidade e de comunicação são finalidades separadas. A amiga só entra na fidelidade após aceite explícito.
- Histórico é auditável; cancelamento, no-show, estorno ou revogação não apagam eventos.

## 2. Jornada completa

1. **Configuração pela dona:** escolhe ativar ou pausar; nome interno da campanha; início e fim (qualquer intervalo de datas, inclusive meses diferentes); quantidade de envelopes; mimo da cliente; mimo da amiga; um ou mais serviços ativos e pagos que qualificam.
2. **Emissão:** a ZORVIA gera um QR/link opaco e exclusivo por envelope. O token puro é apresentado uma única vez; somente SHA-256 fica persistido.
3. **Abertura pela cliente:** QR/cartão abre a experiência pública. O servidor valida campanha, período, disponibilidade do envelope e regras antiabuso.
4. **Agendamento da cliente atual:** escolhe um serviço elegível, profissional/sem preferência e horário real retornado pela agenda; o booking é confirmado pela mesma operação transacional já usada pela agenda. O mimo fica reservado e garantido para aquele atendimento; só é entregue após a conclusão e confirmação de pagamento do serviço.
5. **Convite da amiga:** a cliente recebe um link de vale único, compartilhável. O token é opaco, de alta entropia, armazenado como hash e associado ao envelope de origem.
6. **Primeira visita da amiga:** a amiga abre o link, informa os dados mínimos, escolhe um serviço elegível e um horário disponível. A reserva usa o motor de agenda existente. O voucher fica reservado àquela reserva.
7. **CRM e fidelidade:** na confirmação do primeiro agendamento, a amiga é criada/associada ao CRM sem revelar a existência de um telefone previamente cadastrado. Na adesão à fidelidade, recebe aviso e fornece consentimento explícito; o mecanismo existente de membership/ledger continua sendo a fonte de verdade.
8. **Conclusão:** somente atendimento concluído e serviço pago libera o mimo correspondente. Cancelamento, no-show, estorno ou serviço gratuito não consomem o benefício; a regra de revalidação e eventual reabertura é aplicada por transação.
9. **Painel:** apresenta envelopes emitidos/abertos, agendamentos, retornos concluídos, vales emitidos/usados/expirados e amigas convertidas em primeira visita paga. Métricas não contam simples cliques como conversão.

## 3. Regras de elegibilidade e prevenção de abuso

### Campanha
- `starts_on <= ends_on`; a campanha pode cobrir qualquer mês. A data é interpretada no fuso IANA configurado em `businesses.timezone`.
- Só pode ser ativada se houver pelo menos um serviço ativo com preço maior que zero vinculado à campanha.
- A agenda revalida serviço ativo, preço positivo, profissional e slot no instante do booking; E2 não confia em valores ou horários vindos do browser.
- Mimos são descrições de itens/experiências adicionais. Não há campo de desconto nem ajuste de preço.
- A quantidade emitida é fixa na ativação. Reposição exige operação explícita auditada e dentro dos limites do plano.

### Envelope
- Um envelope só pode ser aberto uma vez e associado a uma cliente por campanha.
- Token aleatório de alta entropia; apenas hash persistido; comparação em tempo constante quando aplicável.
- Uma cliente não pode reivindicar múltiplos envelopes da mesma campanha.
- QR revogado, expirado, fora do período, esgotado ou pertencente a outro tenant retorna resposta pública genérica, sem revelar dados internos.

### Vale da amiga
- Um vale por envelope; hash único e token puro nunca é persistido.
- Uso único, com reserva atômica para um agendamento e consumo apenas após atendimento concluído e pago.
- Autoindicação é proibida: telefone normalizado da amiga não pode coincidir com o da cliente que compartilhou.
- A indicação é de primeira visita: telefone já associado a cliente daquele estabelecimento não qualifica como nova amiga. A resposta pública não confirma se o telefone existe.
- Um telefone indicado não pode consumir mais de um vale desta campanha.
- Cancelamento/no-show libera o voucher somente conforme regra de reabertura controlada; estorno após benefício entregue exige revisão gerencial e evento compensatório.
- Limites de tentativas, rate limiting e proteção contra enumeração serão aplicados no endpoint público da E2.

### Privacidade
- Coletar somente nome e telefone necessários para agendamento/CRM.
- Consentimento de agenda, fidelidade e marketing deve ser explícito e separado.
- Compartilhar link não concede consentimento para campanhas de WhatsApp.
- Não exibir lista de clientes, telefone completo, histórico de agenda ou dados de outra cliente na rota pública.

## 4. Modelo de dados por fase

Todas as tabelas incluem `business_id`, chaves estrangeiras compostas para consistência de tenant, timestamps e RLS.

### E1 — Fundação
| Tabela | Responsabilidade |
|---|---|
| `digital_envelope_campaigns` | Configuração, período, quantidade, mimos, estado, autor e versão das regras. |
| `digital_envelope_campaign_services` | Serviços elegíveis do próprio tenant; trigger/RPC exige serviço ativo e preço > 0. |
| `digital_envelopes` | Unidade individual com hash do token QR, estado, cliente reivindicadora e vínculo de reserva/visita. |
| `digital_friend_vouchers` | Um vale por envelope, hash único, estado, expiração, cliente indicada e agendamento/visita de resgate. |

RPCs de escrita privilegiada validam owner/admin, assinatura e limites no servidor, serializam ativações por tenant, emitem tokens somente uma vez e registram auditoria. Nenhum INSERT/UPDATE/DELETE direto do browser em envelopes ou vales.

### E2 — Abertura pública e agendamento
- Rota pública de abertura por token, sem acesso direto às tabelas.
- RPC/Edge Function pública com rate limit e respostas sem enumeração.
- Integração com disponibilidade e booking da Agenda A2/A3, respeitando o slot real, duração e bloqueio transacional.
- Reserva do mimo vinculada ao agendamento e ao snapshot do serviço pago.
- Token de envelope é consumido/associado atomicamente; retries são idempotentes.

### E3 — Vale da amiga e CRM
- Emissão/rotação do token de amiga no momento em que o envelope é aberto e a cliente original conclui seu agendamento elegível, conforme política final.
- Link compartilhável; reserva atômica do vale a um primeiro agendamento elegível.
- Upsert seguro no CRM, telefone normalizado e bloqueio de autoindicação/cliente existente.
- Registro de origem da aquisição no CRM, sem duplicar cliente.
- Adesão à fidelidade via fluxo existente, somente com consentimento explícito; não escrever diretamente no ledger.

### E4 — Painel e mensuração
- Indicadores: emitidos, abertos, agendamentos da cliente, retornos concluídos/pagos, vales emitidos, compartilhamentos quando mensuráveis, vales usados/expirados e amigas convertidas.
- Funil por campanha e período; taxas com denominadores explícitos.
- Receita não será atribuída ao mimo sem vínculo de visita e confirmação operacional; sem promessas de ROI.
- RLS e agregações sempre filtradas por tenant. Dados públicos não alimentam painel.

## 5. Limites por plano — proposta técnica inicial

A agenda e o QR público são requisitos da jornada. Como o plano Essencial não inclui esses recursos, a proposta inicial é:

| Plano | Campanhas ativas por mês | Envelopes por mês | Acesso |
|---|---:|---:|---|
| Essencial | 0 | 0 | Não disponível |
| Profissional | 1 | 100 | Incluído |
| Premium | 5 | 500 | Incluído |

Regras de contagem propostas:
- Campanhas ativas, agendadas ou pausadas contam para o limite nos meses que intersectam seu período.
- A quantidade total de uma campanha é contabilizada em cada mês tocado por seu período; regra conservadora para impedir fracionamento artificial.
- A ativação é serializada por estabelecimento para impedir duas campanhas concorrentes de ultrapassarem o limite.
- O limite é validado novamente no servidor; esconder botão na interface não é controle de acesso.

**Os números acima são uma proposta inicial, não uma política comercial já aprovada.** E1 os registra no catálogo de limites do plano para permitir ajuste posterior sem mudar o modelo. Israel deve confirmar os números antes da liberação comercial.

## 6. Fases e critérios de aceite

### E1 — Fundação (esta entrega)
- Campanhas, serviços elegíveis, envelopes e vales únicos.
- Hashes SHA-256, índices únicos, estados controlados, FK composta e histórico.
- RLS por tenant; leitura gerencial restrita; tabelas com tokens sem leitura direta pelo cliente.
- RPCs owner/admin para criar e ativar, validar serviço pago, entitlement e quotas no servidor.
- Auditoria, pgTAP de RLS, isolamento, limites, duplicidade, hashes e anti-fraude.
- Nenhuma campanha real é criada nem ativada nesta fase.

### E2 — Abertura pública + agendamento
- Tela pública mobile-first; validação de token e período.
- Escolha de serviço/profissional e horário retornado pela agenda.
- Reserva real transacional; mimo reservado ao atendimento; idempotência, rate limit e tratamento de cancelamento/no-show.

### E3 — Vale da amiga + CRM
- Link único compartilhável; token hash; primeira visita paga.
- CRM sem duplicidade, origem da indicação, anti-autoindicação e consentimento separado.
- Fidelidade pela integração existente e adesão explícita.

### E4 — Painel
- Funil e métricas auditáveis por campanha.
- Retornos e amigas convertidas definidos por atendimento concluído e pago, não por clique ou simples reserva.

## 7. Decisões de produto para Israel

1. **Nome público:** aprovar “Laço Digital” ou escolher outro nome proprietário; validar disponibilidade de marca antes de lançamento.
2. **Limites comerciais:** confirmar 1/100 no Profissional e 5/500 no Premium, ou indicar novas cotas.
3. **Entrega do mimo:** padrão recomendado é reservar na confirmação do agendamento e entregar após conclusão + pagamento do serviço. Confirmar se a cliente recebe o mimo no primeiro atendimento agendado ou se a amiga precisa concluir a visita para liberar o mimo dela.
4. **Prazo do vale da amiga:** proposta de 30 dias após emissão, limitado ao fim da campanha; confirmar ou ajustar.
5. **Primeira visita:** confirmar que cliente já existente no CRM não qualifica como amiga convertida (recomendado: não qualifica).
6. **Serviços elegíveis:** seleção de um ou mais serviços ativos e com preço > 0; confirmar se todos os serviços pagos devem qualificar ou apenas os escolhidos.
7. **Fidelidade da amiga:** manter adesão explícita, separada do agendamento e marketing, como exige a arquitetura de privacidade.

## 8. Fora do escopo desta rodada

- E2, E3 e E4 funcionais.
- WhatsApp automático, disparos, templates ou integrações pagas.
- Desconto, cashback, crédito monetário, sorteio, marketplace ou recompensa financeira.
- Alterar agenda, CRM ou ledger de fidelidade existentes.
- Aplicar migration, alterar dados reais, ativar campanhas, publicar ou fazer merge.
- Alterar o PR #46 de checkout Asaas.
