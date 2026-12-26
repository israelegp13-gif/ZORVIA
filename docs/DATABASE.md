# ZORVIA — Modelo de Dados

Este documento distingue o que já existe no banco do que está planejado para as próximas etapas. O modelo é multi-tenant: os dados operacionais pertencem a um `business_id` e são protegidos por RLS.

## Estado confirmado no Supabase antes desta etapa

A migration remota registrada é `20261226025354_zorvia_initial_multi_tenant_schema`. Ela criou:

| Tabela | Responsabilidade |
|---|---|
| `businesses` | Estabelecimentos (tenant) |
| `profiles` | Perfil associado ao usuário Auth |
| `business_members` | Associação e papel do usuário no estabelecimento |
| `customers` | Clientes finais |

## Fundação adicionada nesta etapa (migration versionada, aguardando aprovação)

| Tabela/objeto | Responsabilidade |
|---|---|
| `services` | Catálogo de serviços, duração e preço |
| `professionals` | Profissionais cadastrados no estabelecimento |
| `business_hours` | Horários semanais de funcionamento |
| `audit_events` | Trilha append-only de ações relevantes |
| `businesses` (novos campos) | Segmento, contato, endereço, imagens, fuso e progresso do onboarding |
| `create_business_with_owner` | Criação transacional do estabelecimento com seu primeiro proprietário |

Papéis suportados: `owner`, `admin`, `manager`, `professional`, `attendant` e `member`. A administração de papéis permanece restrita ao proprietário.

## Regras de integridade e segurança

- Toda tabela operacional tem `business_id` e RLS habilitado.
- O usuário só consulta dados de estabelecimentos dos quais é membro.
- Operações de escrita em serviços, profissionais e horários exigem owner, admin ou manager.
- O bootstrap cria negócio e owner na mesma transação, sem conceder privilégios pelo navegador.
- A auditoria não permite UPDATE ou DELETE via papel autenticado.
- Consentimento de comunicação começa negado em `customers.communication_consent`.
- Chaves secret/service_role nunca são usadas no frontend.

## Entidades previstas nas próximas etapas

| Domínio | Entidades a introduzir |
|---|---|
| CRM | Preferências, tags/segmentos e histórico de contato |
| Fidelidade | Programas, regras, carteiras, lançamentos, recompensas e resgates |
| Operação | Agendamentos, atendimentos e itens/serviços executados |
| Relacionamento | Campanhas, destinatários, tentativas e resultados |
| RECALL | Segmentos de inatividade, listas e tentativas de recuperação |
| AUTOMATIONS | Gatilhos, condições, ações, execuções e falhas |
| INSIGHTS | Consultas/agregações calculadas a partir de dados reais |
| Notificações | Notificações e preferências por usuário |
| Monetização | Planos, limites, assinaturas, faturas e eventos do gateway |
| Administração | Configurações globais e papéis internos da ZORVIA |

Essas entidades são planejamento, não tabelas já implantadas. Cada domínio receberá migration própria, RLS e testes de integridade antes de entrar em produção.

## Reconciliação de migrations

A migration inicial no repositório tinha o prefixo `20261226000000`, mas o histórico remoto confirma a versão `20261226025354` e o nome `zorvia_initial_multi_tenant_schema`. Nesta branch, o arquivo inicial foi renomeado para refletir a versão registrada remotamente. O SQL foi preservado; não executar novamente essa migration em produção. A próxima migration é `20261226030000_foundation_onboarding`.

Antes de aplicar qualquer migration em produção, revisar o diff e executar os advisors do Supabase.
