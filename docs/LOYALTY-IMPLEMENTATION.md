# ZORVIA — fundação técnica do MVP de fidelização

O blueprint funcional completo está em [LOYALTY-MVP.md](LOYALTY-MVP.md).

## Entrega desta etapa

A migration `20261226200000_loyalty_schema_foundation.sql` cria as cinco entidades centrais:
- `loyalty_programs`: regras e estado do programa.
- `loyalty_memberships`: adesão explícita da cliente.
- `loyalty_ledger`: eventos append-only, sem edição ou exclusão.
- `loyalty_rewards`: recompensas com snapshot de título, descrição e validade.
- `loyalty_redemptions`: resgate único por recompensa.

Todas as relações entre clientes, visitas, programas, adesões e recompensas usam chaves compostas com `business_id`, reforçando o isolamento entre estabelecimentos. RLS está habilitado em todas as tabelas. Nesta etapa, a API autenticada tem somente leitura; nenhuma operação de concessão, ajuste ou resgate está liberada.

## Bloqueios intencionais

Não existe ainda RPC de concessão de carimbo nem RPC de resgate. A UI não deve permitir ativar programa, registrar carimbo ou confirmar recompensa antes de essas operações serem implementadas e testadas para idempotência, concorrência, autorização por papel, tenant cruzado e estorno.

## Sequência seguinte

1. RPC transacional para ativação, adesão, concessão de carimbo e emissão de recompensa.
2. RPC transacional de resgate com bloqueio de linha e idempotência.
3. Testes automatizados de RLS, tenant cruzado, retry e concorrência.
4. Painel de fidelização e progresso no perfil da cliente.
5. Preview funcional, validação do usuário e ativação gradual.
