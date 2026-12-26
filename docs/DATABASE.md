# ZORVIA — Modelo de Dados

Este documento separa o schema remoto confirmado das migrations em revisão. O modelo é multi-tenant: dados operacionais pertencem a um `business_id` e devem ser protegidos por RLS e privilégios SQL.

## Estado confirmado no Supabase

As migrations registradas no projeto remoto incluem a fundação multi-tenant, o onboarding e a correção do bootstrap. A consulta ao catálogo remoto confirmou estas tabelas:

| Tabela | Responsabilidade |
|---|---|
| businesses | Estabelecimentos (tenants), perfil e progresso do onboarding |
| profiles | Perfil associado ao usuário Auth |
| business_members | Associação e papel do usuário no estabelecimento |
| customers | Clientes finais |
| services | Catálogo de serviços, duração, preço e estado |
| professionals | Profissionais cadastrados no estabelecimento |
| business_hours | Horários semanais de funcionamento |
| audit_events | Trilha de auditoria de ações relevantes |

Papéis previstos: owner, admin, manager, professional, attendant e member. Operações administrativas em serviços, profissionais e horários exigem owner, admin ou manager.

## Em revisão — PR #9: histórico de atendimentos

A PR #9 adiciona a migration `20261226050000_customer_visit_history.sql` e a interface do histórico no perfil da cliente.

| Tabela/objeto | Responsabilidade |
|---|---|
| customer_visits | Atendimentos concluídos, com data, serviço, profissional, valor e observações |
| customer_visits_customer_business_fk | Garante que a cliente vinculada pertença ao mesmo estabelecimento |
| customer_visits_customer_timeline_idx | Índice para carregar a linha do tempo da cliente |

Os nomes de serviço e profissional são snapshots, preservando o contexto do atendimento mesmo após alterações no catálogo. A leitura e inclusão são permitidas a membros do estabelecimento; edição e exclusão ficam restritas a owner, admin ou manager.

**Status:** migration e interface em revisão na PR #9. A tabela ainda não foi aplicada no Supabase remoto e não deve ser considerada disponível em produção.

## Regras de integridade e segurança

- Cada tabela operacional deve ter `business_id` e RLS habilitado.
- O usuário só consulta dados de estabelecimentos dos quais é membro.
- Escritas administrativas em serviços, profissionais e horários exigem owner, admin ou manager.
- O vínculo de um profissional com usuário autenticado deve pertencer ao mesmo estabelecimento.
- O bootstrap cria negócio e owner na mesma transação.
- `businesses.created_by` é imutável.
- A auditoria não permite UPDATE ou DELETE via papel autenticado.
- Consentimento de comunicação começa negado em `customers.communication_consent`.
- Chaves secret/service_role nunca são usadas no frontend.
- O histórico de atendimentos valida o vínculo cliente/estabelecimento no banco, não apenas no frontend.

## Limitações conhecidas

- `business_hours` aceita apenas períodos em que `closes_at > opens_at`; horários que atravessam a meia-noite não são suportados nesta versão.
- O progresso do onboarding tem quatro etapas; a validação funcional completa de todos os fluxos e do isolamento multi-tenant continua necessária.
- As permissões e policies precisam ser testadas com pelo menos dois usuários e dois estabelecimentos.
- A exclusão de uma cliente com histórico será bloqueada pela FK `ON DELETE RESTRICT`; uma política de arquivamento deve preceder qualquer fluxo de exclusão de clientes.

## Entidades previstas

| Domínio | Entidades a introduzir |
|---|---|
| CRM | Preferências, tags, segmentos, origem e trilha de consentimento |
| Fidelidade | Programas, regras, carteiras, lançamentos, recompensas e resgates |
| Operação | Agendamentos e disponibilidade |
| Relacionamento | Campanhas, destinatários, tentativas e resultados |
| RECALL | Segmentos de inatividade e tentativas de recuperação |
| AUTOMATIONS | Gatilhos, condições, ações, execuções e falhas |
| INSIGHTS | Agregações calculadas a partir de dados reais |
| Notificações | Notificações e preferências |
| Monetização | Planos, limites, assinaturas, faturas e eventos do gateway |

Essas entidades são planejamento, não tabelas já implantadas. Cada domínio receberá migration própria, RLS e testes antes de produção.

## Próxima aplicação de migration

A próxima migration proposta é `20261226050000_customer_visit_history`. Antes de aplicá-la:
1. Aguardar CI e revisar o SQL completo.
2. Confirmar que a versão remota atual corresponde ao histórico de migrations esperado.
3. Aplicar a migration após aprovação do PR.
4. Verificar tabela, índices, grants, RLS e policies no Supabase.
5. Testar cadastro e leitura do histórico com usuário membro e tentativa de acesso entre estabelecimentos.
6. Validar persistência após atualizar a página antes de considerar o recurso disponível em produção.
