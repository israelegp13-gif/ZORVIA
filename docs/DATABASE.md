# ZORVIA — Modelo de Dados

Este documento separa o schema remoto confirmado das migrations ainda em revisão. O modelo é multi-tenant: dados operacionais pertencem a um business_id e devem ser protegidos por RLS e privilégios SQL.

## Estado confirmado no Supabase
A migration remota registrada é 20261226025354_zorvia_initial_multi_tenant_schema. Ela criou:

| Tabela | Responsabilidade |
|---|---|
| businesses | Estabelecimentos (tenants) |
| profiles | Perfil associado ao usuário Auth |
| business_members | Associação e papel do usuário no estabelecimento |
| customers | Clientes finais |

RLS está habilitado nessas quatro tabelas. A migration inicial já aplicada não deve ser executada novamente.

## Fundação em revisão no PR #5
A migration 20261226030000_foundation_onboarding.sql acrescenta:

| Tabela/objeto | Responsabilidade |
|---|---|
| services | Catálogo de serviços, duração e preço |
| professionals | Profissionais cadastrados no estabelecimento |
| business_hours | Horários semanais de funcionamento |
| audit_events | Trilha append-only de ações relevantes |
| businesses (campos) | Segmento, contato, endereço, imagens, fuso e progresso |
| create_business_with_owner | Criação transacional do negócio e do primeiro proprietário |

Papéis previstos: owner, admin, manager, professional, attendant e member. A policy de alteração de papéis exige owner. Operações administrativas em serviços, profissionais e horários exigem owner, admin ou manager.

**Status:** migration versionada na branch, revisada estaticamente e ainda não aplicada no Supabase. Não considerar as tabelas e colunas dessa etapa disponíveis na API remota.

## Regras de integridade e segurança
- Cada tabela operacional deve ter business_id e RLS habilitado.
- O usuário só consulta dados de estabelecimentos dos quais é membro.
- Escritas em serviços, profissionais e horários exigem owner, admin ou manager.
- O vínculo de um profissional com usuário autenticado deve pertencer ao mesmo estabelecimento.
- O bootstrap cria negócio e owner na mesma transação.
- businesses.created_by é imutável.
- A auditoria não permite UPDATE ou DELETE via papel autenticado.
- Consentimento de comunicação começa negado em customers.communication_consent.
- Chaves secret/service_role nunca são usadas no frontend.

## Limitações conhecidas da fundação
- business_hours aceita apenas períodos em que closes_at > opens_at; horários que atravessam a meia-noite não são suportados nesta versão.
- O progresso onboarding_step tem quatro etapas, mas a interface ainda não conclui nem persiste o fluxo completo de serviços, profissionais e horários.
- A migration agora inclui trigger para impedir remoção, rebaixamento ou transferência do último owner. A regra ainda precisa de teste real de exclusão, alteração de papel e cascade de exclusão do estabelecimento antes de produção.
- As permissões e policies precisam ser testadas com pelo menos dois usuários e dois estabelecimentos.

## Entidades previstas
| Domínio | Entidades a introduzir |
|---|---|
| CRM | Histórico de atendimentos, preferências, tags e segmentos |
| Fidelidade | Programas, regras, carteiras, lançamentos, recompensas e resgates |
| Operação | Agendamentos e atendimentos |
| Relacionamento | Campanhas, destinatários, tentativas e resultados |
| RECALL | Segmentos de inatividade e tentativas de recuperação |
| AUTOMATIONS | Gatilhos, condições, ações, execuções e falhas |
| INSIGHTS | Agregações calculadas a partir de dados reais |
| Notificações | Notificações e preferências |
| Monetização | Planos, limites, assinaturas, faturas e eventos do gateway |

Essas entidades são planejamento, não tabelas já implantadas. Cada domínio receberá migration própria, RLS e testes antes de produção.

## Reconciliação de migrations
A versão remota inicial é 20261226025354. O arquivo versionado na branch usa esse mesmo identificador e nome. O SQL foi preservado; não executar novamente a migration inicial em produção.

A próxima migration é 20261226030000_foundation_onboarding. Antes de aplicá-la:
1. Revisar o SQL completo e comparar com o catálogo remoto.
2. Aplicar em ambiente de teste.
3. Testar Auth, bootstrap, RLS, papéis e isolamento.
4. Executar os advisors do Supabase.
5. Obter aprovação explícita antes de qualquer aplicação em produção.
