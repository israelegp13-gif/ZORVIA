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

# Exercise the public booking RPC itself: two distinct idempotency keys race for one slot.
psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f scripts/agenda-a3-concurrency-fixtures.sql >/dev/null
A3_BOOKING_DAY="$(psql "$DB_URL" -X -Atqc "select date_trunc('week', current_date + interval '14 days')::date + 7")"
attempt_public_booking() {
  local key="$1"
  psql "$DB_URL" -X -Atq -v ON_ERROR_STOP=1 -c "
    select public.public_create_booking(
      repeat('c',64),
      'd9300000-0000-4000-8000-000000000021',
      null,
      '${A3_BOOKING_DAY} 10:00:00+00',
      'Cliente Concorrente',
      '5511999990000',
      true,
      false,
      false,
      '$key',
      null,
      null
    )::text;
  "
}
set +e
attempt_public_booking "A3-CONCURRENT-BOOKING-KEY-A1" >"$TMP_DIR/a3-a.log" 2>&1 &
PID_A3_A=$!
attempt_public_booking "A3-CONCURRENT-BOOKING-KEY-B1" >"$TMP_DIR/a3-b.log" 2>&1 &
PID_A3_B=$!
wait "$PID_A3_A"; STATUS_A3_A=$?
wait "$PID_A3_B"; STATUS_A3_B=$?
set -e
SUCCESS_A3_A=0
SUCCESS_A3_B=0
grep -q '"bookingReference"' "$TMP_DIR/a3-a.log" && SUCCESS_A3_A=1 || true
grep -q '"bookingReference"' "$TMP_DIR/a3-b.log" && SUCCESS_A3_B=1 || true
if [[ $((SUCCESS_A3_A + SUCCESS_A3_B)) -ne 1 ]]; then
  echo "Falha: duas chamadas públicas concorrentes devem confirmar exatamente um agendamento."
  cat "$TMP_DIR/a3-a.log" "$TMP_DIR/a3-b.log"
  exit 1
fi
A3_APPOINTMENTS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.appointments where business_id='d9300000-0000-4000-8000-000000000001' and starts_at='${A3_BOOKING_DAY} 10:00:00+00'")"
A3_RESERVATIONS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.calendar_reservations where business_id='d9300000-0000-4000-8000-000000000001' and starts_at='${A3_BOOKING_DAY} 10:00:00+00' and status='active'")"
[[ "$A3_APPOINTMENTS" == "1" && "$A3_RESERVATIONS" == "1" ]] || {
  echo "Falha: a corrida pública deixou appointment/ocupação divergente ($A3_APPOINTMENTS/$A3_RESERVATIONS)."
  cat "$TMP_DIR/a3-a.log" "$TMP_DIR/a3-b.log"
  exit 1
}
echo "OK: a RPC pública A3 confirmou exatamente um agendamento e uma ocupação sob concorrência."
