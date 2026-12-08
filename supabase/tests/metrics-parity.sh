#!/usr/bin/env bash
# Paridad de `dashboard_metrics` (SQL) con `computeDashboard` (mock) sobre datasets
# aleatorios, en varias zonas horarias (incluye cambios de día extremos y horario de verano).
# Requiere la base local (`npm run db:start`). Uso: npm run db:test:parity
cd "$(dirname "$0")/../.."
DB="${DB_CONTAINER:-supabase_db_crm-tienda}"
PSQL="docker exec -i $DB psql -U postgres -q -At"
STORE=ee000000-0000-0000-0000-000000000001
USER_ID=eeeeeeee-0000-0000-0000-00000000000e
DIR=$(mktemp -d)
cleanup() {
  $PSQL -c "delete from public.stores where id='$STORE'; delete from auth.users where id='$USER_ID';" >/dev/null 2>&1
  rm -rf "$DIR"
}
trap cleanup EXIT
status=0
for combo in "America/Managua 0.11" "Pacific/Kiritimati 0.22" "Pacific/Pago_Pago 0.33" \
             "Europe/Madrid 0.44" "Asia/Kolkata 0.55" "America/New_York 0.66"; do
  set -- $combo; tz=$1; seed=$2
  $PSQL -v tz="$tz" -v seed="$seed" < supabase/parity/seed.sql >/dev/null || { echo "No se pudo sembrar"; exit 2; }
  $PSQL -c "select jsonb_build_object(
    'orders', (select jsonb_agg(to_jsonb(o) || jsonb_build_object('order_items', (select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from order_items i where i.order_id = o.id))) from orders o where o.store_id='$STORE'),
    'products', (select jsonb_agg(to_jsonb(p)) from products p where p.store_id='$STORE'),
    'variants', (select jsonb_agg(to_jsonb(v)) from variants v where v.store_id='$STORE'))" > "$DIR/rows.json"
  printf "begin; set local role authenticated; select set_config('request.jwt.claims','{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}',true); select public.dashboard_metrics('$STORE'); commit;" \
    | $PSQL | grep salesToday > "$DIR/rpc.json"
  if PARITY_DIR="$DIR" TZ="$tz" npx vitest run tests/parity/metricsParity.test.ts >"$DIR/out.txt" 2>&1; then
    echo "  ok   - $tz (seed $seed)"
  else
    echo "  FAIL - $tz (seed $seed)"; sed -n 1,40p "$DIR/out.txt"; status=1
  fi
done
exit $status
