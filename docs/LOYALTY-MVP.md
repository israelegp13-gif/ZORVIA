# ZORVIA — Blueprint do módulo de fidelização (MVP)

> **Status: especificação pronta para implementação; não implementado.** Este documento não cria tabelas, não altera dados e não habilita funcionalidades em produção. A implementação só deve começar depois da validação funcional do CRM e do isolamento entre estabelecimentos.

Referências obrigatórias: [Manual ZORVIA](../.agents/skills/manual-zorvia/SKILL.md), [Roadmap de Engenharia](ROADMAP.md), [Roadmap de Produto](PRODUCT-ROADMAP.md) e [Modelo de Dados](DATABASE.md).

## 1. Objetivo e limites do MVP

Transformar atendimentos concluídos em progresso de fidelidade transparente, permitindo que cada estabelecimento reconheça a continuidade das clientes sem depender de cálculos manuais.

**MVP recomendado:** programa de carimbos por atendimentos registrados. É mais simples de explicar e auditar que pontos monetários, não exige inferir valor financeiro e se conecta ao histórico `customer_visits` existente. Nesta primeira versão, todo atendimento registrado após a ativação qualifica; seleção por serviço fica para uma evolução, pois `customer_visits` atualmente armazena `service_name` como snapshot e não possui `service_id` confiável para vincular ao catálogo.

Fora do MVP inicial: pontos por real gasto, níveis VIP, campanhas automáticas, WhatsApp, carteira pública indexável, marketplace de recompensas, gamificação competitiva e múltiplos programas simultâneos por estabelecimento.

## 2. Regras de negócio propostas

1. Cada estabelecimento pode configurar um programa ativo por vez.
2. O programa tem nome, descrição curta, quantidade de visitas necessárias, recompensa e estado (rascunho, ativo, pausado, encerrado).
3. O padrão inicial sugerido é **5 visitas qualificadas para liberar 1 recompensa**. O número é configurável pelo estabelecimento; não é uma promessa de resultado nem regra obrigatória.
4. Uma visita só conta quando o atendimento é concluído e registrado no CRM. No MVP atual, o registro manual em `customer_visits` representa um atendimento concluído; futuramente, a origem deve ser um evento de conclusão da agenda.
5. No MVP, todos os atendimentos registrados após a ativação qualificam. Não oferecer filtro por serviço enquanto `customer_visits` não tiver vínculo estável por `service_id` com FK composta `(business_id, service_id)`. Quando esse vínculo existir, a seleção de serviços poderá ser introduzida; a regra aplicada deverá ser copiada para o evento no momento da concessão.
6. Uma visita concede no máximo um carimbo por programa e cliente. A unicidade da origem impede duplicidade mesmo em retry.
7. Visitas anteriores à ativação do programa não geram carimbos retroativos automaticamente. Importações ou ajustes devem ser uma ação explícita, autorizada e auditada.
8. Ao atingir a meta, o sistema cria uma recompensa disponível. O progresso do ciclo seguinte começa após a concessão; o resgate não concede visitas extras.
9. Resgate exige recompensa disponível, não expirada e operação atômica. Pausar o programa bloqueia novas concessões, mas não invalida recompensas já emitidas: elas continuam resgatáveis até a validade informada na emissão. Duas solicitações simultâneas não podem consumir a mesma recompensa.
10. Se um atendimento for corrigido/cancelado após a concessão, não apagar o lançamento: criar estorno vinculado ao lançamento original. Se a recompensa já tiver sido resgatada, bloquear estorno automático e exigir resolução gerencial explícita.
11. Validade é opcional no MVP. Se configurada, deve ser apresentada antes da adesão e armazenada com a recompensa concedida. Expiração gera evento de ledger; nunca apaga histórico.
12. O estabelecimento define o benefício e assume sua descrição, condições e custo. A interface deve alertar que a recompensa precisa ser sustentável e clara.
13. A adesão ao programa deve ser registrada pelo estabelecimento com ciência e concordância da cliente, incluindo `joined_at` e estado da adesão. Retirada da adesão impede novas concessões, mas não apaga eventos nem direitos já emitidos; a regra para recompensas existentes deve ser respeitada. Adesão à fidelização não equivale a consentimento para marketing ou WhatsApp. O programa não envia mensagens; qualquer comunicação futura depende de base legal, consentimento quando aplicável e preferências apropriadas.
14. Alterações de regras não recalculam lançamentos históricos. Mudanças importantes criam uma nova versão de regra ou exigem pausar e iniciar nova configuração, preservando o histórico.

### Definições para evitar ambiguidades

- **Visita qualificada:** registro de atendimento concluído, pertencente ao mesmo estabelecimento e elegível conforme a regra vigente.
- **Carimbo:** crédito unitário no ledger, vinculado a uma visita de origem.
- **Ciclo:** conjunto de carimbos que progride até uma recompensa.
- **Recompensa disponível:** direito emitido e ainda não resgatado, expirado ou revogado.
- **Resgate:** consumo único de uma recompensa por operação atômica.
- **Estorno:** lançamento compensatório; não exclusão nem edição do evento original.

## 3. Modelo de dados proposto

Todas as tabelas abaixo são **planejadas**, ainda não existem por força deste documento. Todas devem incluir `business_id`, timestamps necessários, chaves estrangeiras compostas para garantir consistência do tenant e RLS habilitado.

| Entidade | Campos essenciais | Finalidade |
|---|---|---|
| `loyalty_programs` | id, business_id, name, description, status, stamps_required, reward_title, reward_description, validity_days, created_by, activated_at | Configuração e estado do programa |
| `loyalty_program_services` | business_id, program_id, service_id | Lista de serviços elegíveis; vazio significa todos os serviços ativos |
| `loyalty_memberships` | id, business_id, program_id, customer_id, joined_at, status | Adesão da cliente ao programa; sem adesão não há concessão |
| `loyalty_ledger` | id, business_id, program_id, membership_id, customer_id, event_type, quantity, source_visit_id, reverses_entry_id, idempotency_key, metadata, created_by | Livro-razão imutável de carimbos, estornos, resgates, expirações e ajustes |
| `loyalty_rewards` | id, business_id, program_id, membership_id, cycle_number, title_snapshot, description_snapshot, status, issued_at, expires_at | Recompensa emitida e seu estado |
| `loyalty_redemptions` | id, business_id, reward_id, redeemed_at, redeemed_by, notes | Registro explícito do resgate |

### Integridade relacional

- FKs compostas `(business_id, customer_id)` para `customers`, `(business_id, source_visit_id)` para `customer_visits`, `(business_id, service_id)` para `services` e equivalentes para programa/adesão/recompensa.
- `UNIQUE (business_id, program_id, customer_id)` em adesões.
- `UNIQUE (business_id, program_id, source_visit_id, event_type)` para concessão originada de visita e `UNIQUE (business_id, idempotency_key)` para operações que recebam chave idempotente; definir tratamento explícito de `NULL` e tipos de evento para que ajustes/estornos não colidam com concessões.
- `UNIQUE (business_id, reward_id)` em resgates para impedir consumo duplo.
- `UNIQUE (business_id, membership_id, cycle_number)` em recompensas emitidas.
- Quantidades inteiras positivas para concessões; estornos usam tipo próprio e referência ao lançamento original, evitando sinal ambíguo.
- Restringir transições de estado com CHECKs e operações transacionais no backend.
- Não usar contadores mutáveis como fonte de verdade. O ledger é a fonte canônica e o progresso é derivado dele. `loyalty_rewards.status` e `loyalty_redemptions` são projeções/consultas operacionais atualizadas na mesma transação, nunca uma segunda fonte independente de verdade; toda transição deve gerar o evento correspondente no ledger. Cache só poderá existir como otimização reconciliável.

## 4. Segurança multi-tenant e autorização

RLS é a barreira de segurança; filtros de `business_id` no frontend são apenas defesa adicional.

- Cada leitura/escrita exige usuário autenticado e membership no mesmo `business_id`.
- Owner/admin/manager podem criar, ativar, pausar, editar configurações e resolver exceções.
- Profissional/attendant/member podem consultar o necessário para operar o programa e registrar ações permitidas, sem editar regras nem ajustar saldos.
- Cliente final não recebe acesso direto às tabelas internas no MVP. Um futuro cartão público usará token opaco, escopo mínimo, expiração/revogação e RPC segura; nunca UUID previsível como autorização.
- Políticas UPDATE precisam de `USING` e `WITH CHECK`; políticas INSERT devem validar tenant, papel e vínculos compostos.
- Nenhuma função privilegiada será adicionada sem justificativa, `auth.uid()` validado, schema não exposto, grants mínimos e revisão de segurança.
- Ledger é append-only para papéis da aplicação: sem UPDATE/DELETE. Correções são novos eventos compensatórios.
- Índices começam com `business_id` e cobrem programa/cliente/data e chaves de idempotência.
- Não armazenar dados pessoais adicionais no ledger; `metadata` deve ser pequena, tipada e sem conteúdo sensível desnecessário.

### Operações transacionais obrigatórias

Implementar concessão e resgate em funções/RPC transacionais com autorização validada no banco:

1. **Conceder carimbo:** validar membership, programa ativo, visita elegível e mesmo tenant; inserir evento idempotente; calcular progresso; emitir recompensa ao completar ciclo, tudo na mesma transação.
2. **Resgatar:** bloquear a recompensa com `SELECT ... FOR UPDATE`; validar estado/validade/permissão; inserir resgate e atualizar estado de forma atômica; falhar com conflito claro se já consumida.
3. **Estornar:** validar papel e motivo; inserir evento compensatório ligado ao original; verificar estado de recompensa e impedir inconsistência quando já resgatada.
4. **Reconciliar:** consulta administrativa que compara ledger e recompensas emitidas; nunca corrige silenciosamente.

## 5. Telas e experiência

Seguir o Manual de Marca: Obsidian `#171321`, Electric Violet `#8065E8`, Soft Violet `#B8A8F5`, Deep Purple `#29243A`, Cloud White `#F4F2F8`, Silver `#9B96A8`; Manrope em títulos e Inter em textos/interface. Visual premium, minimalista, tecnológico e humano. Evitar estética infantil, excesso de neon ou pressão por recompensa.

### Painel do estabelecimento

1. **Visão de fidelidade:** estado do programa, participantes, recompensas disponíveis/resgatadas e atividade recente — sempre com dados reais e período explícito.
2. **Configurar programa:** nome, explicação, meta de visitas, recompensa, validade opcional e serviços elegíveis. Pré-visualização das regras em linguagem simples.
3. **Ativar/pausar:** confirmação que resume impacto; pausar impede novas concessões, mas preserva consulta e resgate conforme regra definida.
4. **Perfil da cliente:** cartão de progresso, visitas qualificadas, histórico de eventos, recompensa disponível e ações permitidas.
5. **Resgatar recompensa:** confirmação com benefício e cliente, seguida de comprovante/status. Sem envio automático.
6. **Auditoria:** filtro por cliente, período, evento e responsável; detalhes de estorno e ajustes gerenciais.

### Experiência futura da cliente (fora do primeiro corte)

Cartão digital mobile-first, acesso por convite/token seguro, nome do estabelecimento, progresso em linguagem clara, regras, recompensa e validade. Não publicar nem indexar informações pessoais. Não exigir instalação de aplicativo para consultar.

### Estados obrigatórios

Carregando, vazio, erro recuperável, sem programa ativo, programa pausado, cliente não participante, progresso inicial, recompensa disponível, recompensa resgatada, recompensa expirada e ação sem permissão. Mensagens claras, sem sugerir que uma recompensa foi concedida antes da confirmação do backend.

## 6. Fluxos principais

**Configurar:** rascunho → revisar regras → ativar → cliente adere → atendimento qualificado → carimbo → progresso → recompensa emitida → resgate.

**Pausar:** ativo → pausado. Não conceder novos carimbos. Manter histórico visível. Recompensas já emitidas continuam resgatáveis até a validade informada na emissão; pausar não altera retroativamente as condições prometidas.

**Cancelar/corrigir atendimento:** evento original permanece; ação autorizada cria estorno. Se recompensa já foi resgatada, encaminhar para resolução gerencial sem débito automático da cliente.

**Alterar regra:** não reescrever histórico. Versionar a regra ou encerrar o programa e iniciar nova versão, mantendo recompensas já emitidas sob as condições prometidas.

## 7. Métricas e definições

- Adesão: clientes participantes / clientes elegíveis no período.
- Visitas qualificadas: concessões únicas por visita.
- Progresso: carimbos líquidos no ciclo atual / meta do programa.
- Recompensas emitidas, disponíveis, resgatadas, expiradas e estornadas.
- Taxa de resgate: recompensas resgatadas / recompensas emitidas elegíveis, com janela declarada.
- Retorno: clientes com novo atendimento em janela definida após participação, comparado por coorte quando houver base suficiente.

Não apresentar aumento de faturamento, retenção ou ROI como fato sem dados, baseline e método de atribuição. O custo da recompensa deve ser informado pelo estabelecimento; o MVP não estima margem automaticamente.

## 8. Critérios de aceite antes de liberar

### Pré-condições bloqueantes
- [x] CRM: editar cliente, salvar e confirmar persistência após reload — validação funcional confirmada pelo usuário em 26/12/2026.
- [x] CRM: registrar atendimento e confirmar persistência após reload — validação funcional confirmada pelo usuário em 26/12/2026.
- [x] Dois estabelecimentos de teste; confirmar que não há leitura ou escrita cruzada — validação funcional confirmada pelo usuário em 26/12/2026.
- [ ] Após criar as tabelas novas, testar RLS para cada uma com owner, manager, professional/attendant e usuário de outro tenant. Esta etapa ainda depende da implementação.

### Fidelização
- [ ] Uma visita elegível gera exatamente um carimbo.
- [ ] Retry da mesma visita não duplica carimbo nem recompensa.
- [ ] Visita de outro tenant, não elegível ou anterior à ativação não concede.
- [ ] A meta emite uma única recompensa no ciclo correto.
- [ ] Resgates simultâneos resultam em um único sucesso.
- [ ] Pausa bloqueia concessões novas sem apagar progresso.
- [ ] Estorno mantém trilha e não apaga o evento original.
- [ ] Alterar regra não recalcula eventos antigos.
- [ ] Ledger e recompensa reconciliam após falha/retry.
- [ ] CI: migration checks, TypeScript/build, lint e testes de integração/RLS.
- [ ] Preview funcional antes de qualquer merge; deploy e produção só após aprovação.

## 9. Plano de implementação após o CRM

1. CRM e isolamento entre dois estabelecimentos validados funcionalmente em 26/12/2026.
2. Confirmar este desenho com uma profissional de beleza e ajustar a linguagem/regras antes de ativar o programa comercialmente.
3. Criar migration versionada para tabelas, constraints, índices, grants e RLS.
4. Implementar RPC transacional e testes automatizados antes da UI de concessão.
5. Implementar painel do estabelecimento e progresso no perfil da cliente.
6. Testar idempotência, concorrência, estorno, validade e isolamento.
7. Fazer PR pequena, CI, revisão; não mergear sem aprovação.
8. Validar preview e só então planejar ativação gradual em produção.

**Regra de avanço:** fidelização não deve ser ligada em produção enquanto o CRM e o isolamento multi-tenant não tiverem evidência funcional. Nenhum dado existente de clientes ou atendimentos será alterado para preparar o módulo.
