# ZORVIA — Blueprint Agenda + QR Code de Entrada (MVP)

**Status:** blueprint aprovado; Fase A1 em implementação nesta PR.  
**Base analisada:** `main` em `bbacf09233fa82c941609401a0bd6803a702ed4d` e schema remoto Supabase consultado em 29/12/2026.  
**Escopo desta PR:** somente schema A1, RLS, testes e documentação. Não aplicar migration em produção, não publicar função e não fazer merge.

## 1. Objetivo e princípios

Entregar uma jornada única que transforme a visita ao estabelecimento em relacionamento contínuo:

1. QR permanente do estabelecimento abre uma página pública ZORVIA, sem autenticação da cliente.
2. A cliente escolhe serviço, profissional ou “sem preferência”, horário disponível e informa nome/WhatsApp.
3. O sistema cria/associa a cliente ao CRM, registra as escolhas de privacidade e confirma o agendamento.
4. Quando houver programa de fidelidade ativo e adesão específica consentida, cria/reutiliza a adesão e disponibiliza o cartão digital individual.
5. Na chegada sem agendamento, o QR permite cadastro/check-in e entrada em uma fila de validação; a equipe confirma o atendimento.
6. A conclusão operacional gera exatamente um atendimento concluído e aciona o fluxo de fidelidade já existente, preservando o ledger append-only e o estorno.

Princípios inegociáveis:
- Isolamento por `business_id` no banco; nunca confiar em `business_id` enviado pelo browser.
- A página pública não lê tabelas diretamente nem recebe chave privilegiada.
- Dados públicos mínimos; nunca listar clientes, pesquisar clientes globalmente ou revelar se um WhatsApp já está cadastrado.
- Conflito de agenda é impedido no PostgreSQL, inclusive em duas requisições simultâneas.
- Operações de fidelidade continuam centralizadas nas regras transacionais existentes; não duplicar carimbos nem escrever diretamente no ledger.
- QR identifica o estabelecimento, não a cliente. O token do cartão individual continua separado do token público do estabelecimento.
- Mobile-first para a cliente; painel operacional otimizado para desktop e tablet, sem quebrar mobile.

## 2. Leitura do schema atual e compatibilidade

A consulta ao Supabase remoto confirmou RLS habilitado nas tabelas operacionais consultadas.

| Entidade atual | Uso no módulo | Observação |
|---|---|---|
| `businesses` | tenant, identidade pública, fuso horário | Já possui `timezone` (padrão `America/Sao_Paulo`). |
| `business_hours` | janela semanal de funcionamento | Não modela escala individual, pausas ou exceções por profissional; não aceita virada de dia (`closes_at > opens_at`). |
| `services` | catálogo e duração | `duration_minutes` já existe; preço e ativo também. |
| `professionals` | equipe e atribuição | Não há agenda individual nem indisponibilidade cadastrada. |
| `customers` | CRM | Possui nome, email, telefone e `communication_consent`; não possui telefone normalizado/único nem trilha de consentimento. |
| `customer_visits` | atendimento efetivamente concluído | Tem snapshots de serviço/profissional, valor e estorno. **Não** é agenda, reserva ou fila. |
| `loyalty_programs` | programa ativo | Índice parcial garante no máximo um programa aberto por estabelecimento. |
| `loyalty_memberships` | adesão individual | Consentimento de fidelidade separado do consentimento de comunicação. |
| `loyalty_ledger` | carimbos e eventos compensatórios | Append-only; índice único impede mais de um carimbo por visita/programa. |
| `loyalty_card_links` | cartão digital individual | Link individual com hash, expiração, revogação e leitura pública via RPC restrita. |

### Integração correta com fidelidade

O fluxo atual é baseado em `customer_visits` e `record_loyalty_visit(p_visit_id)`. A função cria o carimbo de forma idempotente por visita/programa, respeita adesão ativa e programa ativo, e não deve ser substituída por escrita direta em `loyalty_ledger`.

Ao concluir um agendamento:
1. A RPC de conclusão bloqueia a agenda/atendimento e valida tenant, papel e estado.
2. Cria um único `customer_visits` com snapshots do serviço e profissional, valor e horário real.
3. Chama `record_loyalty_visit` na mesma transação (ou invoca uma função interna comum com o mesmo contrato), sem criar um segundo evento paralelo.
4. A repetição da requisição retorna o resultado já concluído; não cria outra visita nem carimbo.
5. Estorno posterior continua usando `reverse_customer_visit`, sem apagar visita nem editar ledger.

**Regra:** não acoplar o ledger à criação do agendamento nem ao check-in. O carimbo nasce somente na conclusão confirmada do atendimento.

## 3. Modelo de dados proposto

As entidades abaixo são propostas para migrations futuras. Nomes finais podem ser ajustados na PR de implementação, desde que os invariantes sejam mantidos.

### 3.1 `business_entry_links` — QR permanente

- `id uuid PK`
- `business_id uuid NOT NULL`
- `token_hash text NOT NULL UNIQUE` — SHA-256 do token aleatório de alta entropia; nunca armazenar o token puro.
- `created_at`, `created_by`, `revoked_at`, `rotated_at`
- FK composta para `businesses`; unicidade parcial para um link ativo por estabelecimento.
- RLS habilitado; sem SELECT/INSERT/UPDATE direto por `anon` ou `authenticated`. Gestão via RPC autenticada owner/admin.
- O QR contém URL pública como `/e/<token-opaco>`. Não usar `businesses.slug`, UUID sequencial ou telefone como segredo.
- Permanente significa estável até revogação/rotação pelo estabelecimento; perda/comprometimento do cartaz exige rotação explícita.

### 3.2 `appointments` — reservas com horário

- `id uuid PK`, `business_id uuid NOT NULL`, `customer_id uuid NOT NULL`, `service_id uuid NOT NULL`, `professional_id uuid NOT NULL`.
- `starts_at timestamptz NOT NULL`, `ends_at timestamptz NOT NULL`; `status` com estados controlados: `confirmed`, `checked_in`, `completed`, `cancelled`, `no_show`.
- `source`: `public_qr`, `staff` ou `walk_in`; snapshots `service_name_snapshot`, `duration_minutes_snapshot`, `price_snapshot`, `professional_name_snapshot`.
- `customer_notes` limitado e opcional; `created_at`, `updated_at`, `cancelled_at`, `cancelled_by`, `cancellation_reason`.
- FKs compostas (`business_id, customer_id`), (`business_id, service_id`) e (`business_id, professional_id`) impedem referências cruzadas entre tenants.
- Check `ends_at > starts_at`; horários são `timestamptz), interpretados/exibidos no fuso de `businesses.timezone`.
- Índices por tenant/data, profissional/data e cliente/data.

### 3.3 Bloqueios e prevenção de conflito

Implementado em A1: `calendar_reservations` é a fonte única de ocupação de profissional, contendo `business_id`, `professional_id`, `starts_at`, `ends_at`, `reservation_type` (`appointment` ou `block`), `appointment_id` opcional, `status` e metadados de bloqueio.

- A migration A1 instala `btree_gist` no schema `extensions` (se ainda não existir).
- Constraint de exclusão GiST sobre `business_id`, `professional_id` e `tstzrange(starts_at, ends_at, '[)')`, ativa para reservas/bloqueios que ocupam agenda.
- A exclusion constraint cobre somente `status = 'active'`; cancelamento libera a reserva por trigger transacional, enquanto atendimentos concluídos permanecem históricos sem liberar faixa passada.
- A criação/remarcação altera appointment e reservation na mesma transação. A constraint do banco é a autoridade final; erro de exclusão vira resposta de “horário acabou de ser reservado”.
- A RPC bloqueia a linha/recursos relevantes e trata violação de exclusão como conflito esperado. A consulta de disponibilidade é informativa; só a transação de reserva garante a vaga.

Alternativa mais simples é manter o bloqueio como linha especial na própria tabela de reservas; não manter tabelas separadas com constraints independentes, pois o PostgreSQL não impede conflito entre tabelas distintas com uma exclusion constraint comum.

### 3.4 `walk_in_queue` — chegada sem horário

- `id`, `business_id`, `customer_id`, `service_id`, `preferred_professional_id` opcional, `assigned_professional_id` opcional.
- `status`: `waiting_validation`, `accepted`, `in_service`, `completed`, `cancelled`, `declined`.
- `queue_date`, `position` (deve ser gerada transacionalmente por estabelecimento/dia na RPC da fase A5), `checked_in_at`, `validated_at`, `validated_by`, observação curta.
- FKs compostas para garantir o mesmo estabelecimento. Índice único parcial para posição ativa por estabelecimento/data.
- A fila não ocupa horário futuro até que a profissional aceite/atribua horário. Ao validar, a RPC cria/associa um appointment e uma reservation com horário definido, ou registra o atendimento como iniciado segundo decisão de produto.
- A tela da profissional mostra apenas fila do próprio estabelecimento e ações permitidas pelo papel.

### 3.5 `customer_privacy_events` — trilha de privacidade

- `id`, `business_id`, `customer_id`, `purpose`, `decision`, `notice_version`, `captured_at`, `capture_source`, `metadata` restrito.
- Eventos imutáveis; sem UPDATE/DELETE para papéis comuns.
- Separar pelo menos: ciência/aceite do aviso de privacidade necessário à jornada, adesão opcional à fidelidade e autorização opcional de marketing/contato.
- Não converter automaticamente aceite do aviso em `customers.communication_consent=true`. Esse campo existente continua significando autorização de comunicação.
- A adesão à fidelidade permanece registrada em `loyalty_memberships` com `consent_method='digital'` e seu estado próprio.

### 3.6 `app_notifications` — notificações internas

- `id`, `business_id`, `recipient_user_id`, `appointment_id` opcional, `type`, `title`, `body`, `read_at`, `dedupe_key` único por tenant, `created_at`.
- Eventos fase 1: novo agendamento, cancelamento e alteração relevante.
- Destinatários devem ser derivados no servidor a partir dos membros/papéis do estabelecimento e, quando definido, da profissional atribuída. Nunca aceitar `recipient_user_id` arbitrário do browser.
- RLS por tenant e destinatário; nenhuma notificação contém telefone completo ou dados de outra cliente.

## 4. RPCs e fronteira pública

### 4.1 Superfície pública via Worker

A página pública chama apenas endpoints same-origin do Worker, por exemplo:
- `GET /api/public-entry/:token/context`
- `GET /api/public-entry/:token/availability?service=...&professional=...`
- `POST /api/public-entry/:token/book`
- `POST /api/public-entry/:token/check-in`

O Worker aplica rate limit por IP + token hash (sem registrar token bruto), limites de corpo, validação de método/origem, respostas uniformes e encaminhamento com segredo interno para Edge Function dedicada. A Edge Function chama RPCs com service role, nunca devolvendo chave ou payload bruto do banco. O token do QR é público por desenho; rate limit e validação de entrada reduzem abuso, mas não substituem CAPTCHA/OTP se o abuso justificar.

A rota pública não recebe nem consulta `business_id` como autoridade. O banco resolve o tenant pelo hash do QR e valida status do estabelecimento, serviço, profissional e horário.

### 4.2 RPCs propostas

| RPC | Acesso | Responsabilidade |
|---|---|---|
| `public_entry_context(token_hash)` | service_role somente | Resolver token ativo e retornar nome/logo, serviços ativos e profissionais ativos, sem dados de clientes. |
| `public_available_slots(token_hash, service_id, professional_id?, date_range)` | service_role somente | Validar tenant, duração e expediente; retornar somente slots livres e dados mínimos. “Sem preferência” agrega profissionais elegíveis, sem expor agenda nominal de clientes. |
| `public_create_booking(token_hash, service_id, professional_id, starts_at, customer_input, privacy_choices, idempotency_key)` | service_role somente | Validar tudo no banco; criar/associar cliente; registrar escolhas de privacidade; reservar atomicamente; criar notificação; tratar adesão fidelidade se consentida. |
| `public_create_walk_in(token_hash, service_id, preferred_professional_id?, customer_input, privacy_choices, idempotency_key)` | service_role somente | Criar/associar cliente e entrada na fila do dia em estado de validação; nunca retorna outras entradas da fila. |
| `staff_validate_walk_in(queue_id, decision, professional_id?, starts_at?)` | authenticated + papel autorizado | Confirmar, recusar ou atribuir profissional/horário; cria reservation na mesma transação quando aplicável. |
| `staff_upsert_appointment(...)` | authenticated + papel autorizado | Criar agendamento manual ou remarcar com controle de conflito. |
| `staff_cancel_appointment(appointment_id, reason)` | authenticated + papel autorizado | Cancelar, liberar ocupação e gerar notificação. |
| `staff_block_time(professional_id, starts_at, ends_at, reason)` | authenticated + papel autorizado | Criar bloqueio na mesma fonte de ocupação. |
| `staff_complete_appointment(appointment_id, amount?, notes?, idempotency_key)` | authenticated + papel autorizado | Concluir uma vez, criar `customer_visits` e acionar `record_loyalty_visit` atomicamente. |

Todas as RPCs SECURITY DEFINER devem ter `SET search_path = ''`, nomes de objetos totalmente qualificados, validação explícita de tenant e papel, entradas limitadas e grants mínimos. Revogar EXECUTE de `PUBLIC`, `anon` e `authenticated` nas RPCs públicas internas; conceder somente a `service_role`. RPCs de staff revogam `PUBLIC`/`anon` e concedem a `authenticated`, com `auth.uid()` e checagem de papel dentro do corpo. A exposição externa é somente via Worker/Edge Function.

Não criar uma RPC pública que aceite `business_id` e devolva cliente por telefone. Não devolver mensagens distintas que permitam inferir cadastro de WhatsApp.

### 4.3 Idempotência e concorrência

- Toda mutação pública recebe `idempotency_key` aleatória por tentativa, com unique index por tenant/operação.
- Duplo clique/retry de rede retorna o mesmo resultado, sem duplicar cliente, appointment, fila ou notificação.
- Constraint de exclusão é obrigatória; teste com duas sessões concorrentes tentando o mesmo profissional/faixa deve produzir exatamente uma reserva.
- Duração e fim do slot são recalculados no servidor a partir de `services.duration_minutes`; nunca confiar em duração/preço enviados pelo browser.
- Remarcação é transação única: reserva antiga e nova não podem ficar ambas ativas nem liberar a vaga antes de validar a nova.

## 5. Fluxos de produto

### 5.1 Cliente — agendamento público

1. Ler QR e abrir página leve `/e/:token`.
2. Ver nome, marca e serviços ativos do estabelecimento.
3. Escolher serviço.
4. Escolher profissional ou “sem preferência”. No modo sem preferência, o sistema mostra horários agregados e a reserva final escolhe uma profissional elegível dentro da transação.
5. Escolher data e horário retornados pela disponibilidade.
6. Informar nome e WhatsApp; exibir aviso de privacidade e escolhas separadas.
7. Confirmar; mostrar resumo, data, horário, serviço e orientação de contato/cancelamento.
8. Se fidelidade ativa, oferecer adesão opcional e separada. Se aceita, criar membership e link de cartão digital individual usando fluxo interno seguro; nunca presumir adesão por marcar aviso de privacidade.

### 5.2 Cliente — check-in sem agendamento

1. QR abre a mesma entrada pública, com ação “Cheguei sem agendamento”.
2. Escolhe serviço, profissional preferida (opcional), nome e WhatsApp.
3. Confirma aviso/privacidade e preferências opcionais.
4. Recebe confirmação de entrada na fila, sem ver nomes, telefones, posições identificáveis ou horários de outras clientes.
5. A equipe valida a entrada e atribui profissional/horário; a cliente recebe estado atualizado apenas por comprovante opaco não enumerável ou página de confirmação de sessão.

### 5.3 Assinante/equipe — agenda

- Visões dia e semana; filtros por profissional e status.
- Criar, remarcar, cancelar e bloquear horários.
- Detalhe do appointment com histórico mínimo necessário, contato restrito a papéis autorizados e trilha de alterações.
- Ações de check-in, iniciar e concluir, com confirmação explícita para concluir.
- A fila sem horário aparece separada da grade de horários, ordenada por chegada e estado.
- Estados vazios e conflitos devem orientar a ação, sem diálogos nativos; respeitar design system ZORVIA.

### 5.4 Notificações fase 1

- Criar notificação in-app para assinante/equipe em novo agendamento e cancelamento.
- A cliente vê confirmação imediata na própria página pública.
- Sem WhatsApp, SMS, e-mail transacional ou lembrete automático nesta fase.
- Preparar tipos/eventos e preferências para futura fila de entrega, mas não criar integração, cron, webhook pago ou dependência externa agora.

## 6. Telas e componentes

**Cliente (mobile-first):**
- Entrada do estabelecimento (marca, serviços, agendar / cheguei).
- Seleção de serviço e profissional.
- Calendário/slots livres, com fuso e duração claros.
- Formulário nome + WhatsApp + privacidade em linguagem simples.
- Confirmação de agendamento/fila.
- Tela de adesão opcional à fidelidade e acesso ao cartão, quando elegível.

**Assinante/equipe:**
- Agenda Dia / Semana.
- Colunas por profissional, com filtro e navegação de data.
- Drawer/modal de criar/editar agendamento.
- Bloqueio de horário.
- Fila de check-in QR.
- Detalhe do atendimento com ações de validar, iniciar, concluir e cancelar.
- Central de notificações in-app e estado lido/não lido.
- Configuração/visualização/rotação do QR permanente e material para impressão.

**Marca:** Obsidian `#171321`, Electric Violet `#8065E8`, Soft Violet `#B8A8F5`, Deep Purple `#29243A`, Cloud White `#F4F2F8`, Silver `#9B96A8`; Manrope em títulos e Inter em controles/textos. Evitar rosa e neon. Contraste AA, áreas de toque confortáveis, feedback de carregamento/erro e foco visível.

## 7. Fases de implementação em PRs pequenos

| PR | Entrega | Dependências / saída verificável |
|---|---|---|
| A1 — Agenda schema | Migrations de appointments, calendar_reservations, walk_in_queue, índices, FKs compostas, RLS, exclusion constraint e pgTAP | Sem UI; testes tenant, estados, conflito e concorrência. |
| A2 — QR e RPC pública | business_entry_links, RPCs context/availability, Worker + Edge Function pública com rate limit e allowlist | QR de teste; nenhuma tabela exposta à página pública; testes de token inválido/revogado e rate limit. |
| A3 — Booking + CRM | RPC transacional de agendamento, associação/cadastro de cliente, idempotência e trilha de privacidade | Jornada pública completa; teste de duplicidade e isolamento; decisão de verificação de WhatsApp resolvida. |
| A4 — Agenda staff | Visão dia/semana, criar/remarcar/cancelar, bloqueios e autorização por papel | Testes UI e RPC; conflito concorrente no banco. |
| A5 — QR check-in | Fila do dia, cadastro público, validação/atribuição pela equipe e estados | Testes de fila concorrente, validação e privacidade entre clientes. |
| A6 — Conclusão + fidelidade | Conclusão idempotente criando customer_visit e acionando o fluxo existente; cartão digital opcional após adesão | Testes de um carimbo, retry sem duplicidade, sem programa, sem consentimento e estorno preservado. |
| A7 — Notificações internas | Eventos de novo agendamento/cancelamento, lista in-app e leitura | RLS por destinatário/tenant, deduplicação e testes de autorização. |
| A8 — Preparação fase seguinte | Contratos de eventos, preferências e arquitetura de lembretes/WhatsApp | Somente documentação/testes de contrato; sem provedor, cron ou custo externo até aprovação. |

Cada PR deve incluir migration própria revisada, pgTAP, teste de isolamento entre pelo menos dois estabelecimentos, teste de papéis, build/lint e evidência de comportamento. Nenhuma migration remota ou publicação de função ocorre sem autorização explícita e etapa de validação separada.

## 8. Critérios de aceite do MVP

### Segurança e privacidade
- [ ] Cliente pública acessa apenas endpoints do Worker; não há SELECT direto às tabelas.
- [ ] Token QR é aleatório, armazenado como hash, revogável/rotacionável e não deriva de slug/UUID.
- [ ] Token do QR não é confundido com token do cartão individual.
- [ ] Respostas públicas nunca contêm UUID interno de cliente, telefone completo de terceiros, lista de clientes ou dados de agenda nominal.
- [ ] Telefone não é chave pública enumerável nem endpoint de descoberta.
- [ ] RLS em todas as novas tabelas; grants mínimos; RPC SECURITY DEFINER com search_path vazio e autorização explícita.
- [ ] Rate limit no Worker, limites de payload, respostas uniformes e logs sem PII/token bruto.
- [ ] Isolamento por tenant testado em leitura e escrita.

### Agenda e consistência
- [ ] Serviço determina duração no servidor; fuso vem de `businesses.timezone`.
- [ ] Nenhum profissional pode ter duas reservas ativas sobrepostas, mesmo sob concorrência.
- [ ] Bloqueio também impede reserva concorrente.
- [ ] Remarcação/cancelamento são transacionais e auditáveis.
- [ ] Check-in sem horário fica na fila de validação, sem ocupar slot até atribuição.
- [ ] Retry não duplica booking, fila, notificação, visita ou carimbo.

### Fidelidade
- [ ] Programa ativo não implica adesão automática.
- [ ] Adesão exige ação afirmativa e registro próprio.
- [ ] Cartão é criado somente para membership ativa/consentida.
- [ ] Conclusão chama fluxo de carimbo existente uma única vez.
- [ ] Ledger segue append-only; estorno usa `reverse_customer_visit` e mantém trilha.

### Experiência e notificações
- [ ] Jornada cliente completa em mobile, inclusive telas de erro/sem horários.
- [ ] Agenda dia/semana, fila e ações staff funcionam por papel.
- [ ] Notificações in-app de novo agendamento e cancelamento chegam aos destinatários autorizados.
- [ ] Cliente recebe confirmação na página, sem integração externa.
- [ ] Visual segue Manual de Marca ZORVIA e acessibilidade básica.

## 9. Plano de testes

**pgTAP / banco**
- constraints e FKs compostas: service, customer e professional de outro tenant são rejeitados.
- exclusion constraint: sobreposição é rejeitada; intervalos adjacentes `[)` são aceitos; cancelado libera faixa; bloqueio impede reserva.
- concorrência: duas sessões tentam o mesmo profissional/horário; exatamente uma vence.
- idempotência: mesmo `idempotency_key` não cria duplicatas.
- RPCs: role/grant correto, token inexistente/revogado/rotacionado, estabelecimento inativo, serviço/profissional inativo, fora do expediente.
- isolamento: tenant A não lê/altera agenda/fila/notificações de B.
- privacidade: público não pode chamar RPC interna diretamente nem consultar tabelas.
- fidelidade: membership somente com consentimento; conclusão única gera no máximo um carimbo; retry não duplica; estorno reverte conforme regra existente.
- autorização staff: owner/admin/manager e profissional/atendente conforme matriz de permissões aprovada.

**Integração / Worker**
- rate limit por token/IP; payload acima do limite; token malformado; origem e método inválidos.
- não registrar token, nome ou telefone em logs.
- resposta pública com allowlist exata.
- falha de Edge Function/DB não confirma agendamento ao cliente.

**E2E**
- QR → agendamento → CRM → confirmação → agenda staff → check-in → conclusão → cartão (se consentido) → estorno.
- QR → walk-in → fila → validação → atendimento.
- duas clientes concorrentes disputando o mesmo slot.
- cancelamento/remarcação e notificações.
- cliente de um estabelecimento não consegue inferir dados de outro.

## 10. Decisões do diretor e pontos ainda abertos

### Decisões aprovadas pelo Israel

1. **Expediente:** `business_hours` do estabelecimento é o padrão; ajustes por profissional prevalecem nos dias configurados. A migration A1 cria `professional_business_hours`; ausência de override herda o horário do estabelecimento.
2. **“Sem preferência”:** a disponibilidade considera profissionais elegíveis e a reserva transacional escolhe uma que ainda tenha o horário livre. O algoritmo de desempate será definido na A3/A4, mantendo a constraint como última autoridade.
3. **Cancelamento/remarcação pela cliente:** permitido pelo próprio link de confirmação até 2 horas antes. A1 ainda não cria esse token nem RPC; isso fica para A3.
4. **Cartão digital:** se a cliente aderir voluntariamente a um programa ativo, o cartão será apresentado na própria tela de confirmação. A implementação fica para A6.
5. **Privacidade/LGPD:** finalidades separadas para dados necessários ao agendamento, adesão à fidelidade e comunicação/marketing. Não converter aviso de privacidade em `communication_consent=true`; a trilha de eventos será implementada em A3.
6. **Notificações:** notificações internas de agendamento/cancelamento para owner e profissional responsável. A implementação fica em A7.

### Pontos que ainda exigem decisão do Israel

1. **Identidade por WhatsApp:** sem OTP, não é seguro assumir titularidade. A proposta técnica é não fundir nem atualizar cliente existente automaticamente só pelo telefone; definir se a fase A3 aceita cadastro duplicado conservador ou exige confirmação manual.
2. **Fila walk-in:** a A1 modela fila por estabelecimento/dia, com preferência/atribuição de profissional e posição única ativa. Falta definir se a equipe pode iniciar atendimento imediatamente sem atribuir slot na grade.
3. **Matriz de permissões:** A1 isola por membro do estabelecimento; RPCs futuras precisam definir ações por owner/admin/manager/professional/attendant, inclusive acesso ao telefone.
4. **Janela pública de cancelamento/remarcação:** a regra de 2 horas está fechada; falta definir se a cliente pode remarcar mais de uma vez e se a janela é calculada pelo horário local do estabelecimento (proposta: sim, convertido para `timestamptz`).
5. **Duração/intervalos:** A1 usa `services.duration_minutes` e snapshot de duração. Definir se haverá buffer de preparação/limpeza em fase posterior.
6. **Exceções de expediente:** feriados, fechamento excepcional e pausas intradiárias não estão no schema A1; decidir se entram na A4 ou numa fase posterior.
7. **Retenção:** prazo para manter fila recusada/cancelada e logs de segurança ainda precisa de política aprovada.

## 11. Limites desta proposta

- Não inclui lembretes automáticos, WhatsApp, SMS, e-mail transacional, gateway, cron ou provedor externo.
- Não altera domínio, DNS, Workers de produção, Edge Functions publicadas ou segredos.
- Não muda as RPCs certificadas do cartão/ledger; integra por uma camada interna testada.
- A migration e os testes desta Fase A1 estão versionados nesta PR; não foram aplicados em produção.
- O blueprint descreve desenho e contratos propostos; disponibilidade de funcionalidade só poderá ser declarada após implementação, CI, revisão, deploy autorizado e validação E2E.


## 12. Implementação A2 — QR público e catálogo

A PR #31 implementa a camada de entrada pública sem iniciar agendamento:
- `business_entry_links` persiste somente SHA-256 do token, com um link ativo por estabelecimento e revogação/rotação.
- `public_entry_context(text)` é SECURITY DEFINER, usa `search_path = ''`, resolve tenant pelo hash e retorna apenas nome/logo/fuso, serviços ativos e nomes de profissionais ativos. EXECUTE é concedido somente a `service_role`.
- `issue_business_entry_link` e `revoke_business_entry_link` verificam `auth.uid()` e papel owner/admin.
- Worker same-origin valida Origin, método, Content-Type, tamanho/corpo e rate limit antes de encaminhar para a Edge Function. A falha do rate limiter bloqueia a chamada.
- A página pública `/e/:token` é mobile-first e não consulta tabelas diretamente.
- A2 não implementa disponibilidade, agendamento, check-in, CRM público, OTP, WhatsApp ou envio externo.

**Operação:** antes do deploy da Edge Function e do Worker, cadastrar o mesmo segredo `PUBLIC_ENTRY_PROXY_SECRET` como secret do Supabase Function e do Cloudflare Worker, sem versioná-lo. A Edge Function deve ser publicada com `verify_jwt=false`, pois o Worker + segredo de proxy + verificação Auth nas ações de gestão compõem a fronteira de acesso. O endpoint não deve ser ativado em produção antes dessa configuração e de testes de ponta a ponta.

## 13. Implementação A3 — agendamento público e CRM

A branch `feat/agenda-a3-public-booking` implementa a jornada de reserva pela página pública do QR:
- A página mobile-first permite escolher serviço, profissional ou “sem preferência”, data e horário retornado pela disponibilidade.
- A disponibilidade é calculada no banco usando fuso do estabelecimento, expediente da loja intersectado com ajustes da profissional, duração cadastrada do serviço e toda ocupação ativa em `calendar_reservations` (agendamentos e bloqueios).
- A RPC de booking recalcula tenant, serviço, duração, profissional, expediente e fim do horário. A exclusion constraint GiST permanece como autoridade final para duas chamadas simultâneas.
- O booking cria cliente no CRM, appointment, calendar reservation e eventos de privacidade na mesma transação. A idempotência é por estabelecimento e chave aleatória.
- A página nunca consulta tabelas diretamente; Worker aplica limite por IP + hash do QR e valida origem, método, tamanho e payload. A Edge Function chama RPCs SECURITY DEFINER liberadas apenas a `service_role`.
- Consentimentos são separados: tratamento necessário ao agendamento, adesão opcional à fidelidade e marketing/comunicação opcional. `customers.communication_consent` recebe somente a escolha de marketing.
- Com programa ativo e adesão afirmativa, a transação cria `loyalty_memberships` e persiste somente o hash do cartão. A Edge Function devolve o token individual uma única vez para exibição do cartão na confirmação; nenhuma mensagem externa é enviada.
- Telefone é normalizado e armazenado no CRM, mas nunca aparece na resposta pública, não pode ser pesquisado e não é usado para descobrir/associar cadastro existente.
- Sem OTP/verificação de titularidade, cada nova chave de agendamento cria um registro CRM próprio, mesmo quando o WhatsApp já exista. Retry com a mesma chave não duplica o agendamento. Isso evita sequestro/mesclagem indevida de cadastro por telefone.

**Limites A3:** não inclui cancelamento/remarcação pública, agenda interna, check-in/fila, notificação interna, WhatsApp/SMS/e-mail externo ou integração com provedor. A migration A3 permanece apenas na branch/PR até aprovação e aplicação autorizada.
