# ZORVIA — Roadmap de Engenharia e Entrega

Este é o quadro operacional do repositório. O status descreve o que foi implementado no código, não o que está disponível em produção. A estratégia está em [PRODUCT-ROADMAP.md](PRODUCT-ROADMAP.md) e no [MANUAL ZORVIA](../.agents/skills/manual-zorvia/SKILL.md).

## Etapa 0 — Identidade e infraestrutura
- [x] React, TypeScript e Vite.
- [x] Identidade visual e tokens ZORVIA.
- [x] Landing institucional na rota raiz da main.
- [x] Projeto Supabase e cliente frontend com publishable key.
- [x] Cloudflare Workers com integração GitHub.
- [x] Schema multi-tenant inicial aplicado: businesses, profiles, business_members e customers.
- [ ] Verificar build de produção após o último merge.
- [ ] Testar navegação pública e fallback SPA no workers.dev.

## Etapa 1 — Fundação de negócio e acesso (PR #5)
- [x] Implementação de cadastro, login, confirmação de e-mail e recuperação/troca de senha no código da branch.
- [x] Implementação inicial de proteção de rota e persistência de sessão no código da branch.
- [x] Implementação de criação de estabelecimento via RPC transacional no código da branch.
- [x] Landing pública preservada na raiz e área de acesso separada em /app.
- [x] Migration de fundação com negócios, serviços, profissionais, horários e auditoria versionada.
- [x] Verificação estática de nomes e delimitadores de migrations no CI.
- [ ] CI verde no commit mais recente.
- [ ] Confirmar Redirect URLs do Supabase para produção, preview e localhost.
- [ ] Aplicar migration em ambiente de teste após revisão SQL.
- [ ] Testar signup, confirmação, login, logout, recuperação e sessão em Preview.
- [ ] Testar criação do estabelecimento e papel owner.
- [ ] Testar isolamento com dois usuários e dois estabelecimentos.
- [ ] Validar permissões, último owner, papéis e operações entre tenants.
- [ ] Validar onboarding completo com serviços, equipe e horários.
- [ ] Só então solicitar aprovação para merge e aplicação em produção.

## Etapa 2 — CRM e histórico
- [x] Painel inicial com indicadores reais de clientes, serviços e profissionais.
- [x] Cadastro de clientes com nome, contato, observações e consentimento explícito.
- [x] Busca de clientes por nome, telefone e e-mail.
- [x] Estados de vazio, erro, carregamento e sucesso no fluxo inicial.
- [x] Perfil de cliente com edição de nome, contato, observações e consentimento de comunicação (isolado por estabelecimento no frontend e protegido por RLS).
- [ ] Arquivamento, filtros avançados, paginação e histórico completo.
- [x] Histórico manual de atendimentos concluídos por cliente (migration e interface em PR; depende de CI e validação funcional).
- [ ] Histórico de atendimentos e serviços executados: validação de isolamento/RLS e fluxo real.
- [ ] Preferências, origem do cadastro e trilha de consentimento.
- [ ] Testes automatizados de RLS e isolamento por negócio.

**Nota:** interface e integração inicial no código; ainda exigem CI, validação funcional e teste de isolamento antes de serem consideradas prontas para produção.

## Etapa 3 — Fidelização
- [ ] Definir regras do MVP com profissionais de beleza.
- [ ] Programas por visitas, valor ou pontos.
- [ ] Ledger imutável, idempotência, estornos e resgates.
- [ ] Cartão digital e portal mobile-first da cliente.
- [ ] Testes de concorrência e auditoria.

## Etapa 4 — RECALL e relacionamento
- [ ] Regras configuráveis de intervalo de retorno.
- [ ] Segmentação explicável e listas de clientes para atenção.
- [ ] Campanhas e modelos de mensagem.
- [ ] Consentimento, frequência, opt-out e registro de tentativas.
- [ ] Integrações oficiais somente após credenciais e testes reais.

## Etapa 5 — Automação e INSIGHTS
- [ ] Filas, retentativas, logs, idempotência e central de notificações.
- [ ] Métricas de frequência, retorno, fidelização e reativação.
- [ ] Relatórios baseados em dados reais.
- [ ] Recomendações explicáveis.

## Etapa 6 — Monetização e prontidão comercial
- [ ] Planos, limites, cobrança recorrente e cancelamento.
- [ ] Webhooks idempotentes e reconciliação.
- [ ] Segurança, LGPD, retenção e exclusão/anonimização.
- [ ] Testes unitários, integração e ponta a ponta.
- [ ] Acessibilidade, responsividade, observabilidade e backups.
- [ ] Pilotos, suporte e documentação operacional.

## Critério de conclusão
Cada módulo exige modelo de dados, regras de backend, RLS, interface com estados completos, testes, persistência verificada e evidência de uso. Integrações externas só são concluídas após configuração e teste real. Marcar [x] significa código presente e revisado; não significa deploy ou validação de produção.
