#!/usr/bin/env bash
set -euo pipefail

DB_URL="\${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
OWNER_ID="30000000-0000-4000-8000-000000000001"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

command -v psql >/dev/null 2>&1 || { echo "psql não encontrado"; exit 1; }

psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f scripts/loyalty-concurrency-fixtures.sql >/dev/null

authenticated_call() {
  local statement="$1"
  psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -c "
    begin;
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '$OWNER_ID', true);
    select set_config('request.jwt.claims', '{\"sub\":\"$OWNER_ID\",\"role\":\"authenticated\"}', true);
    select pg_sleep(0.25);
    $statement;
    commit;
  "
}

# 1) Duas sessões tentam consumir a mesma recompensa.
set +e
authenticated_call "select public.redeem_loyalty_reward('c5000000-0000-4000-8000-000000000001', 'race double redeem');" >"$TMP_DIR/redeem-a.log" 2>&1 &
PID_A=$!
authenticated_call "select public.redeem_loyalty_reward('c5000000-0000-4000-8000-000000000001', 'race double redeem');" >"$TMP_DIR/redeem-b.log" 2>&1 &
PID_B=$!
wait "$PID_A"; STATUS_A=$?
wait "$PID_B"; STATUS_B=$?
set -e
if [[ "$STATUS_A" -eq 0 && "$STATUS_B" -eq 0 ]] || [[ "$STATUS_A" -ne 0 && "$STATUS_B" -ne 0 ]]; then
  echo "Falha: concorrência de resgate deveria produzir exatamente um sucesso."
  cat "$TMP_DIR/redeem-a.log" "$TMP_DIR/redeem-b.log"
  exit 1
fi
REDEMPTIONS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.loyalty_redemptions where reward_id='c5000000-0000-4000-8000-000000000001'")"
[[ "$REDEMPTIONS" == "1" ]] || { echo "Falha: quantidade de resgates=$REDEMPTIONS"; exit 1; }
echo "OK: resgate concorrente consumiu a recompensa uma única vez."

# 2) Duas sessões processam a mesma visita ao mesmo tempo.
authenticated_call "select public.record_loyalty_visit('c4000000-0000-4000-8000-000000000003');" >"$TMP_DIR/visit-a.log" 2>&1 &
PID_A=$!
authenticated_call "select public.record_loyalty_visit('c4000000-0000-4000-8000-000000000003');" >"$TMP_DIR/visit-b.log" 2>&1 &
PID_B=$!
wait "$PID_A"
wait "$PID_B"
STAMPS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.loyalty_ledger where event_type='stamp' and source_visit_id='c4000000-0000-4000-8000-000000000003'")"
[[ "$STAMPS" == "1" ]] || { echo "Falha: visita concorrente gerou $STAMPS carimbos"; exit 1; }
echo "OK: concessão concorrente da mesma visita gerou um único carimbo."

# 3) Estorno e resgate competem pela mesma recompensa.
set +e
authenticated_call "select public.reverse_loyalty_stamp((select id from public.loyalty_ledger where source_visit_id='c4000000-0000-4000-8000-000000000004' and event_type='stamp'), 'race reverse/redeem', 'concurrency-reversal-2');" >"$TMP_DIR/reverse.log" 2>&1 &
PID_A=$!
authenticated_call "select public.redeem_loyalty_reward('c5000000-0000-4000-8000-000000000002', 'race reverse/redeem');" >"$TMP_DIR/redeem-race.log" 2>&1 &
PID_B=$!
wait "$PID_A"; STATUS_A=$?
wait "$PID_B"; STATUS_B=$?
set -e
if [[ "$STATUS_A" -eq 0 && "$STATUS_B" -eq 0 ]] || [[ "$STATUS_A" -ne 0 && "$STATUS_B" -ne 0 ]]; then
  echo "Falha: corrida estorno/resgate deveria produzir exatamente um sucesso."
  cat "$TMP_DIR/reverse.log" "$TMP_DIR/redeem-race.log"
  exit 1
fi
STATE="$(psql "$DB_URL" -X -Atqc "select status from public.loyalty_rewards where id='c5000000-0000-4000-8000-000000000002'")"
REVERSALS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.loyalty_ledger where event_type='reversal' and reverses_entry_id=(select id from public.loyalty_ledger where source_visit_id='c4000000-0000-4000-8000-000000000004' and event_type='stamp')")"
RACE_REDEMPTIONS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.loyalty_redemptions where reward_id='c5000000-0000-4000-8000-000000000002'")"
if [[ "$STATE" == "redeemed" && "$REVERSALS" == "0" && "$RACE_REDEMPTIONS" == "1" ]]; then
  echo "OK: resgate venceu a corrida; estorno não deixou evento parcial."
elif [[ "$STATE" == "revoked" && "$REVERSALS" == "1" && "$RACE_REDEMPTIONS" == "0" ]]; then
  echo "OK: estorno venceu a corrida; recompensa foi revogada sem resgate."
else
  echo "Falha: estado inconsistente após corrida estorno/resgate: status=$STATE reversals=$REVERSALS redemptions=$RACE_REDEMPTIONS"
  cat "$TMP_DIR/reverse.log" "$TMP_DIR/redeem-race.log"
  exit 1
fi
