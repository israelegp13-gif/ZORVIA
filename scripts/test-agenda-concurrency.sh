#!/usr/bin/env bash
set -euo pipefail

DB_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
command -v psql >/dev/null 2>&1 || { echo "psql não encontrado"; exit 1; }

psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f scripts/agenda-concurrency-fixtures.sql >/dev/null

attempt_block() {
  local reason="$1"
  psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -c "
    begin;
    select pg_sleep(0.35);
    insert into public.calendar_reservations (
      business_id, professional_id, reservation_type, starts_at, ends_at, block_reason
    ) values (
      'c9300000-0000-4000-8000-000000000001',
      'c9300000-0000-4000-8000-000000000031',
      'block',
      '2031-03-10 10:00:00+00',
      '2031-03-10 11:00:00+00',
      '$reason'
    );
    commit;
  "
}

set +e
attempt_block "Concorrência A" >"$TMP_DIR/a.log" 2>&1 &
PID_A=$!
attempt_block "Concorrência B" >"$TMP_DIR/b.log" 2>&1 &
PID_B=$!
wait "$PID_A"; STATUS_A=$?
wait "$PID_B"; STATUS_B=$?
set -e

if [[ "$STATUS_A" -eq 0 && "$STATUS_B" -eq 0 ]] || [[ "$STATUS_A" -ne 0 && "$STATUS_B" -ne 0 ]]; then
  echo "Falha: duas sessões disputando a mesma faixa devem produzir exatamente um sucesso."
  cat "$TMP_DIR/a.log" "$TMP_DIR/b.log"
  exit 1
fi

ACTIVE="$(psql "$DB_URL" -X -Atqc "
  select count(*) from public.calendar_reservations
  where business_id='c9300000-0000-4000-8000-000000000001'
    and professional_id='c9300000-0000-4000-8000-000000000031'
    and status='active'
    and starts_at='2031-03-10 10:00:00+00'
    and ends_at='2031-03-10 11:00:00+00'
")"
[[ "$ACTIVE" == "1" ]] || {
  echo "Falha: esperava uma única ocupação ativa, obtido $ACTIVE."
  cat "$TMP_DIR/a.log" "$TMP_DIR/b.log"
  exit 1
}
echo "OK: duas sessões concorrentes disputaram a mesma faixa; exatamente uma reserva foi persistida."
