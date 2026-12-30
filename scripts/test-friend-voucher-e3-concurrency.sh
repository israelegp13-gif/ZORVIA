#!/usr/bin/env bash
set -euo pipefail
DB_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
command -v psql >/dev/null 2>&1 || { echo "psql não encontrado"; exit 1; }
psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f scripts/friend-voucher-e3-concurrency-fixtures.sql >/dev/null
TOKEN="$(psql "$DB_URL" -X -Atq -v ON_ERROR_STOP=1 -c "set role service_role; select public.public_digital_envelope_context(repeat('a',64))->'friendVoucher'->>'token';")"
[[ "$TOKEN" =~ ^[a-f0-9]{64}$ ]] || { echo "Falha ao emitir vale sintético E3"; exit 1; }
BOOKING_DAY="$(psql "$DB_URL" -X -Atq -v ON_ERROR_STOP=1 -c "select date_trunc('week',current_date+interval '14 days')::date+7")"
attempt_friend_booking() {
  local key="$1"
  psql "$DB_URL" -X -Atq -v ON_ERROR_STOP=1 -c "
    set role service_role;
    select public.public_friend_create_booking(
      encode(extensions.digest(convert_to('$TOKEN','UTF8'),'sha256'),'hex'),
      'e3900000-0000-4000-8000-000000000021',
      'e3900000-0000-4000-8000-000000000031',
      ('${BOOKING_DAY} 10:00:00+00')::timestamptz,
      'Amiga concorrente E3',
      '61999990001',
      true,false,false,false,
      '$key',null,null
    )::text;
  "
}
set +e
attempt_friend_booking "E3-RACE-FRIEND-KEY-A1" >"$TMP_DIR/a.log" 2>&1 & PID_A=$!
attempt_friend_booking "E3-RACE-FRIEND-KEY-B1" >"$TMP_DIR/b.log" 2>&1 & PID_B=$!
wait "$PID_A"; STATUS_A=$?
wait "$PID_B"; STATUS_B=$?
set -e
SUCCESS_A=0; SUCCESS_B=0
grep -q '"bookingReference"' "$TMP_DIR/a.log" && SUCCESS_A=1 || true
grep -q '"bookingReference"' "$TMP_DIR/b.log" && SUCCESS_B=1 || true
if [[ $((SUCCESS_A + SUCCESS_B)) -ne 1 ]]; then
  echo "Falha: duas sessões concorrentes devem consumir o mesmo vale exatamente uma vez."
  cat "$TMP_DIR/a.log" "$TMP_DIR/b.log"
  exit 1
fi
APPOINTMENTS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.appointments where business_id='e3900000-0000-4000-8000-000000000010' and public_idempotency_key in ('E3-RACE-FRIEND-KEY-A1','E3-RACE-FRIEND-KEY-B1')")"
RESERVATIONS="$(psql "$DB_URL" -X -Atqc "select count(*) from public.calendar_reservations where business_id='e3900000-0000-4000-8000-000000000010' and starts_at='${BOOKING_DAY} 10:00:00+00' and status='active'")"
[[ "$APPOINTMENTS" == "1" && "$RESERVATIONS" == "1" ]] || {
  echo "Falha: corrida deixou $APPOINTMENTS appointments e $RESERVATIONS reservas."
  cat "$TMP_DIR/a.log" "$TMP_DIR/b.log"
  exit 1
}
echo "OK: duas sessões disputaram o mesmo vale E3; exatamente um agendamento e uma reserva foram persistidos."
