#!/usr/bin/env bash
# Pruebas de concurrencia REALES (varias sesiones de Postgres a la vez) · 8.2b.
# Requiere la base local en marcha (`npm run db:start`) y `docker`.
# Uso: npm run db:test:concurrency
set -u
DB_CONTAINER="${DB_CONTAINER:-supabase_db_crm-tienda}"
PSQL=(docker exec -i "$DB_CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -q -At)

STORE=51c00000-0000-0000-0000-000000000001
USER_ID=aaaac000-0000-0000-0000-00000000000a
CUSTOM_CLAIMS="{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}"
OUT=$(mktemp -d)
FAILS=0

sql() { "${PSQL[@]}" -c "$1"; }
pass() { echo "  ok   - $1"; }
fail() { echo "  FAIL - $1"; FAILS=$((FAILS + 1)); }
check() { # check "descripción" esperado obtenido
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (esperado: $2, obtenido: $3)"; fi
}

purge() { sql "delete from public.stores where id = '$STORE'; delete from auth.users where id = '$USER_ID';" >/dev/null 2>&1; }
cleanup() { purge; rm -rf "$OUT"; }
trap cleanup EXIT
purge

sql "
insert into auth.users (id, aud, role, email) values ('$USER_ID', 'authenticated', 'authenticated', 'conc@test.dev');
insert into public.stores (id) values ('$STORE');
insert into public.store_members (store_id, user_id, role) values ('$STORE', '$USER_ID', 'owner');
insert into public.settings (store_id, store_name) values ('$STORE', 'Concurrencia');
insert into public.products (id, store_id, name, category, price) values
  ('a1c00000-0000-0000-0000-000000000001', '$STORE', 'P', 'C', 1000);
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1c00000-0000-0000-0000-00000000000a', '$STORE', 'a1c00000-0000-0000-0000-000000000001', 'M', 'A', 1),
  ('b1c00000-0000-0000-0000-00000000000b', '$STORE', 'a1c00000-0000-0000-0000-000000000001', 'L', 'A', 5),
  ('b1c00000-0000-0000-0000-00000000000c', '$STORE', 'a1c00000-0000-0000-0000-000000000001', 'S', 'A', 5);
" || { echo "No se pudo preparar la base"; exit 2; }

VA=b1c00000-0000-0000-0000-00000000000a
VB=b1c00000-0000-0000-0000-00000000000b
VC=b1c00000-0000-0000-0000-00000000000c

# Ejecuta una sentencia COMO el usuario, en su propia transacción y sesión.
# run_as <archivo-salida> <sql> [segundos-de-pausa-antes-del-commit]
run_as() {
  local file=$1 stmt=$2 pause=${3:-0}
  {
    echo "begin; set local role authenticated; select set_config('request.jwt.claims', '$CUSTOM_CLAIMS', true);"
    echo "$stmt"
    [ "$pause" != 0 ] && echo "select pg_sleep($pause);"
    echo "commit;"
  } | "${PSQL[@]}" >"$file" 2>&1
  echo $? >"$file.rc"
}

# Los pedidos de partida se crean con la propia RPC suplantando al usuario.
make_quote() {
  printf "begin; set local role authenticated; select set_config('request.jwt.claims', '%s', true); select public.create_order('%s', '%s'); commit;" \
    "$CUSTOM_CLAIMS" "$STORE" "$1" | "${PSQL[@]}" | grep -E '^[0-9a-f-]{36}$'
}
stock_of() { sql "select stock from public.variants where id = '$1'"; }

echo "1) Dos apartados simultáneos de la última unidad (con retención del bloqueo)"
O1=$(make_quote "{\"channel\":\"tienda\",\"items\":[{\"variantId\":\"$VA\",\"qty\":1}]}")
O2=$(make_quote "{\"channel\":\"tienda\",\"items\":[{\"variantId\":\"$VA\",\"qty\":1}]}")
T0=$(date +%s.%N)
run_as "$OUT/s1" "select public.transition_order('$O1', 'reserved');" 2 &
sleep 0.7
run_as "$OUT/s2" "select public.transition_order('$O2', 'reserved');" &
wait
T1=$(date +%s.%N)
rc1=$(cat "$OUT/s1.rc"); rc2=$(cat "$OUT/s2.rc")
check "la primera sesión gana" 0 "$rc1"
check "la segunda sesión falla" 3 "$rc2"
grep -q insufficient_stock "$OUT/s2" && pass "la segunda falla con insufficient_stock" || fail "error esperado insufficient_stock: $(cat "$OUT/s2")"
check "stock final = 0 (nunca negativo)" 0 "$(stock_of $VA)"
check "exactamente un pedido apartado" 1 "$(sql "select count(*) from public.orders where store_id='$STORE' and status='reserved'")"
check "el otro pedido sigue cotizado (sin cambios parciales)" 1 "$(sql "select count(*) from public.orders where store_id='$STORE' and status='quoted'")"
ELAPSED=$(echo "$T1 - $T0" | bc)
[ "$(echo "$ELAPSED >= 1.9" | bc)" = 1 ] && pass "la segunda esperó el bloqueo de la primera (${ELAPSED}s)" || fail "no hubo espera de bloqueo (${ELAPSED}s)"

echo "2) Ocho create_order simultáneos apartando la última unidad"
sql "update public.variants set stock = 1 where id = '$VA'; delete from public.orders where store_id='$STORE';" >/dev/null
for i in 1 2 3 4 5 6 7 8; do
  run_as "$OUT/c$i" "select public.create_order('$STORE', '{\"channel\":\"tienda\",\"status\":\"reserved\",\"items\":[{\"variantId\":\"$VA\",\"qty\":1}]}');" &
done
wait
ok=0; stockfail=0
for i in 1 2 3 4 5 6 7 8; do
  [ "$(cat "$OUT/c$i.rc")" = 0 ] && ok=$((ok + 1))
  grep -q insufficient_stock "$OUT/c$i" && stockfail=$((stockfail + 1))
done
check "solo una creación tiene éxito" 1 "$ok"
check "las otras siete fallan por stock" 7 "$stockfail"
check "stock final = 0" 0 "$(stock_of $VA)"
check "un único pedido guardado" 1 "$(sql "select count(*) from public.orders where store_id='$STORE'")"

echo "3) Correlativo: 12 cotizaciones simultáneas sin repetidos ni huecos"
sql "delete from public.orders where store_id='$STORE'; update public.stores set last_order_number = 0 where id='$STORE';" >/dev/null
for i in $(seq 1 12); do
  run_as "$OUT/n$i" "select public.create_order('$STORE', '{\"channel\":\"tienda\",\"items\":[{\"variantId\":\"$VB\",\"qty\":1}]}');" &
done
wait
check "12 pedidos creados" 12 "$(sql "select count(*) from public.orders where store_id='$STORE'")"
check "números 1..12 distintos y consecutivos" "1|12|12" "$(sql "select min(number)||'|'||max(number)||'|'||count(distinct number) from public.orders where store_id='$STORE'")"
check "last_order_number = 12" 12 "$(sql "select last_order_number from public.stores where id='$STORE'")"

echo "4) Sin interbloqueo: pedidos que listan las mismas variantes en orden opuesto"
sql "delete from public.orders where store_id='$STORE'; update public.variants set stock = 50;" >/dev/null
OA=$(make_quote "{\"channel\":\"tienda\",\"items\":[{\"variantId\":\"$VB\",\"qty\":1},{\"variantId\":\"$VC\",\"qty\":1}]}")
OB=$(make_quote "{\"channel\":\"tienda\",\"items\":[{\"variantId\":\"$VC\",\"qty\":1},{\"variantId\":\"$VB\",\"qty\":1}]}")
for round in 1 2 3; do
  run_as "$OUT/d1" "select public.transition_order('$OA', 'reserved'); select pg_sleep(0.3);" &
  run_as "$OUT/d2" "select public.transition_order('$OB', 'reserved'); select pg_sleep(0.3);" &
  wait
  check "ronda $round: ambas tienen éxito" "0 0" "$(cat "$OUT/d1.rc") $(cat "$OUT/d2.rc")"
  grep -qi deadlock "$OUT/d1" "$OUT/d2" && fail "hubo interbloqueo"
  # volver a cotizado para repetir (como administrador)
  sql "update public.orders set status='quoted' where store_id='$STORE'; update public.variants set stock = 50;" >/dev/null
done
check "stock de L tras la última ronda (restablecido)" 50 "$(stock_of $VB)"

echo
if [ "$FAILS" -eq 0 ]; then echo "Concurrencia: todo correcto"; else echo "Concurrencia: $FAILS fallo(s)"; exit 1; fi
