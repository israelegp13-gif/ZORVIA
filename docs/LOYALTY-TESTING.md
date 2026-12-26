# Suíte automatizada do módulo de fidelização

## Como executar

A suíte usa pgTAP e o stack local do Supabase. Ela não se conecta ao projeto remoto.

```bash
supabase start
supabase test db
supabase stop --no-backup
```

O GitHub Actions executa os mesmos comandos no job `database-tests`. O stack local aplica as migrations do repositório antes dos testes. Cada arquivo pgTAP roda em transação e termina com rollback, mantendo os fixtures isolados.

## Cobertura atual

- Existência das cinco tabelas e RLS habilitado em todas.
- Ausência de escrita direta no ledger e grants mínimos para anon/authenticated.
- Permissões e SECURITY DEFINER das RPCs privilegiadas.
- Adesão exige ciência explícita.
- Concessão por visita e retry sem duplicidade.
- Emissão de recompensa ao atingir a meta.
- Estorno compensatório, referência ao lançamento original e revogação de recompensa não resgatada.
- Idempotência do estorno.
- Reaquisição de ciclo e nova emissão no ledger.
- Retirada idempotente, preservação de recompensa e trilha de auditoria.
- Atendimento posterior à retirada não gera carimbo; atendimento ocorrido antes dela pode ser processado posteriormente.
- Isolamento entre tenants e autorização por papel.

## Limitações que permanecem

- O cenário de estorno quando a recompensa já foi resgatada precisa de um teste de integração adicional com uma recompensa resgatada e seu resgate registrado.
- Concorrência real entre sessões independentes (duplo resgate, duas concessões simultâneas e corrida entre estorno e resgate) ainda exige harness multi-conexão; os testes pgTAP em uma sessão não provam esse comportamento.
- O pipeline local deve confirmar que todas as migrations históricas são reproduzíveis do zero. Uma falha nessa etapa deve ser corrigida antes de considerar a suíte aprovada.

Nenhum teste usa dados do Supabase remoto. Nenhuma migration foi aplicada ao projeto remoto.
