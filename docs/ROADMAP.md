# ZORVIA — Roadmap de Produto e Engenharia

Este roadmap organiza a entrega em fatias verticais testáveis. Nenhuma etapa é considerada concluída apenas por existir uma tela ou uma tabela.

## Etapa 0 — Infraestrutura e identidade
- [x] React, TypeScript e Vite
- [x] Identidade visual ZORVIA e landing institucional inicial
- [x] Projeto Supabase e cliente frontend configurado
- [x] Cloudflare Workers com publicação por GitHub
- [x] Fundação multi-tenant inicial: negócios, perfis, membros e clientes
- [ ] Reconciliação e validação automatizada de migrations
- [ ] CI obrigatório para build, lint e testes

## Etapa 1 — Fundação de negócio e acesso
- [x] Modelo inicial multi-tenant e RLS
- [ ] Validar em ambiente de preview: cadastro, confirmação de e-mail, login, recuperação/troca de senha e persistência da sessão (implementação adicionada ao PR #5)
- [ ] Validar proteção da área autenticada e retomada do onboarding (implementação inicial adicionada ao PR #5)
- [ ] Aplicar migration aprovada e testar criação do estabelecimento com owner
- [ ] Perfil do negócio, serviços, profissionais e horários
- [ ] Gestão inicial de papéis e convites
- [ ] Testes de isolamento entre dois estabelecimentos

## Etapa 2 — Operação e CRM
- [ ] Dashboard com dados reais e estados vazios
- [ ] CRM: cadastro, pesquisa, filtros, paginação e perfil do cliente
- [ ] Serviços e equipe integrados ao fluxo de operação
- [ ] Histórico de atendimentos e compras
- [ ] Segmentações automáticas baseadas em regras explícitas

## Etapa 3 — Fidelização
- [ ] Programas por visitas, valor gasto, pontos e metas
- [ ] Carteira/cartão digital individual
- [ ] Ledger imutável de pontos e selos
- [ ] Recompensas, validade e resgates transacionais
- [ ] Estornos, idempotência e trilha de auditoria
- [ ] Portal mobile-first do cliente e QR/link seguro

## Etapa 4 — Agenda e atendimento
- [ ] Agenda diária, semanal e mensal
- [ ] Página pública de agendamento
- [ ] Bloqueio transacional de conflitos de horário
- [ ] Atendimento integrado ao serviço, profissional e cliente
- [ ] Concessão de fidelidade apenas após atendimento elegível

## Etapa 5 — Relacionamento e recorrência
- [ ] Campanhas segmentadas e modelos de mensagem
- [ ] Preferências, consentimento e opt-out
- [ ] RECALL com períodos configuráveis e métricas reais
- [ ] Integrações WhatsApp Business/e-mail, sem simular envios
- [ ] AUTOMATIONS com histórico, retentativas e falhas
- [ ] Central de notificações

## Etapa 6 — Inteligência comercial
- [ ] INSIGHTS baseados exclusivamente em dados reais
- [ ] Indicadores de frequência, retorno e recuperação
- [ ] Recomendações explicáveis e sem promessas preditivas
- [ ] Exportações e relatórios

## Etapa 7 — Monetização e administração
- [ ] Planos e limites configuráveis
- [ ] Assinaturas, pagamentos, histórico e cancelamento
- [ ] Gateway recorrente adequado ao Brasil
- [ ] Webhooks idempotentes e reconciliação de pagamentos
- [ ] Painel administrativo da ZORVIA com autorização no backend

## Etapa 8 — Prontidão comercial
- [ ] Segurança, LGPD, retenção e exclusão/anonimização
- [ ] Testes unitários, integração e ponta a ponta
- [ ] Acessibilidade e responsividade desktop/mobile
- [ ] Observabilidade, backup e resposta a incidentes
- [ ] Documentação de operação e suporte
- [ ] Validação com estabelecimentos-piloto

## Critério de conclusão

Cada módulo exige: modelo de dados, regras no backend, RLS, interface com estados de carregamento/vazio/erro, testes e verificação de persistência. Integrações externas só serão marcadas como concluídas após credenciais, configuração e teste real.
