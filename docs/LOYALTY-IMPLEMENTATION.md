# Operações transacionais do MVP de fidelização

Esta etapa adiciona RPCs para criar/configurar programa, ativar/pausar, registrar adesão com ciência explícita, conceder carimbo a partir de atendimento, resgatar recompensa, estornar carimbo e retirar adesão.

## Segurança e integridade

- RPCs de escrita usam `SECURITY DEFINER` com `search_path = ''`, verificação de `auth.uid()` e autorização por papel no estabelecimento.
- Execução revogada de `PUBLIC` e `anon`; concedida somente a `authenticated`.
- Tabelas continuam sem privilégios DML diretos para usuários autenticados; operações de escrita passam pelas RPCs.
- A adesão exige confirmação explícita de ciência da cliente e registra método (`in_person`, `digital`, `verbal`). Isso não é consentimento de marketing.
- Concessão verifica estabelecimento, programa ativo, data do atendimento, adesão válida na data da visita e unicidade da visita.
- O processamento serializa operações pela linha da adesão; retries da mesma visita não criam carimbos duplicados.
- Recompensa é emitida na mesma transação do carimbo e preserva título, descrição e validade como snapshot.
- Resgate bloqueia a recompensa com `FOR UPDATE`; uma segunda tentativa não consegue consumir o mesmo benefício.
- Se a recompensa estiver expirada no momento da tentativa, a RPC registra a expiração e retorna `status=expired`.

## Estorno compensatório

RPC: `public.reverse_loyalty_stamp(p_stamp_entry_id, p_reason, p_idempotency_key)`.

- Somente owner/admin/manager podem estornar.
- Exige motivo e chave idempotente; uma visita/carimbo só pode ser estornada uma vez.
- O lançamento original permanece intacto; um evento `reversal` é adicionado ao ledger append-only.
- O progresso líquido é recalculado a partir de carimbos e estornos.
- Recompensas disponíveis de ciclos que deixaram de atingir a meta são revogadas com evento `reward_revoked`.
- Se qualquer recompensa afetada já tiver sido resgatada, a operação falha integralmente com `loyalty_reversal_blocked_reward_already_redeemed`; nenhuma alteração parcial é mantida.
- Se um ciclo revogado voltar a atingir a meta por uma nova visita válida, a recompensa pode ser reativada e uma nova emissão fica registrada no ledger.
- Repetir a chamada com a mesma chave e o mesmo carimbo retorna o resultado anterior; reutilizar a chave para outro evento falha.

## Retirada de adesão

RPC: `public.withdraw_loyalty_membership(p_membership_id, p_reason)`.

- Somente owner/admin/manager podem registrar a retirada.
- A adesão passa para `withdrawn` com timestamp; repetição é idempotente.
- O evento é registrado em `audit_events`.
- Nenhum carimbo futuro é concedido após a retirada. Um atendimento ocorrido antes da retirada ainda pode ser processado posteriormente, respeitando a data do evento.
- Histórico, carimbos e recompensas já emitidas são preservados. Recompensas existentes continuam sujeitas às condições e validade originais.

## Verificações e limites

O CI atual valida nomes/delimitadores das migrations, build e lint. Isso **não executa o SQL em um Postgres de teste** e não comprova RLS, concorrência ou comportamento transacional.

Antes de aplicar migrations ao Supabase remoto ou liberar a interface, executar em banco isolado:
- concessão repetida da mesma visita e retry com a mesma chave;
- estorno repetido, chave idempotente reutilizada para outro carimbo e dois estornos simultâneos;
- estorno que revoga recompensa disponível;
- estorno bloqueado quando recompensa afetada já foi resgatada, confirmando rollback integral;
- reaquisição de ciclo após revogação;
- retirada repetida e tentativa de nova concessão após retirada;
- atendimento ocorrido antes da retirada, mas processado depois;
- usuário sem papel gerencial, usuário de outro tenant e chamadas sem autenticação;
- duas operações concorrentes de concessão/resgate e verificação de ledger/recompensas;
- leitura RLS por owner, manager, professional/attendant e usuário de outro estabelecimento.

Nenhuma migration deste PR foi aplicada ao Supabase remoto. Nenhuma funcionalidade foi habilitada na interface ou em produção.
