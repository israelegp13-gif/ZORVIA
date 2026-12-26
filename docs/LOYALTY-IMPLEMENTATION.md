# Operações transacionais do MVP de fidelização

Esta etapa adiciona RPCs para criar/configurar programa, ativar/pausar, registrar adesão com ciência explícita, conceder carimbo a partir de atendimento e resgatar recompensa.

## Segurança

- RPCs de escrita usam `SECURITY DEFINER` com `search_path = ''`, verificação de `auth.uid()` e autorização por papel no estabelecimento.
- Execução revogada de `PUBLIC` e `anon`; concedida somente a `authenticated`.
- Tabelas continuam sem privilégios DML diretos para usuários autenticados.
- A adesão exige confirmação explícita de ciência da cliente e registra método (`in_person`, `digital`, `verbal`). Isso não é consentimento de marketing.
- Concessão verifica estabelecimento, programa ativo no momento do atendimento, adesão ativa anterior à visita e unicidade da visita.
- Recompensa é emitida na mesma transação do carimbo e preserva título, descrição e validade como snapshot.
- Resgate bloqueia a recompensa com `FOR UPDATE`; uma segunda tentativa não consegue consumir o mesmo benefício.
- Se a recompensa estiver expirada no momento da tentativa, a RPC registra a expiração e retorna `status=expired`.

## Limites desta entrega

Estorno compensatório de visita, retirada de adesão, reconciliação administrativa e testes de concorrência automatizados continuam pendentes. Por isso, estas RPCs não devem ser ativadas em produção até completar a suíte de testes e o fluxo de estorno descrito em `LOYALTY-MVP.md`.
