-- Pruebas (pgTAP) · 8.7: dashboard_metrics reproduce las reglas de domain/metrics.ts
-- y cuenta los días en la zona horaria de la TIENDA. Los instantes se construyen a partir de
-- la medianoche local de cada zona, así el resultado no depende de la hora a la que se corra.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev');
-- S1 en UTC+14 (Kiritimati) y S2 en UTC−11 (Pago Pago): siempre hay ≥ 24 h entre sus "hoy".
insert into public.stores (id, timezone) values
  ('51000000-0000-0000-0000-000000000001', 'Pacific/Kiritimati'),
  ('52000000-0000-0000-0000-000000000002', 'Pacific/Pago_Pago');
-- Rol explícito: desde 11.1 el rol por defecto es 'seller'.
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');

-- Medianoche local de hoy en cada zona.
create temp table mid as select
  ((now() at time zone 'Pacific/Kiritimati')::date::timestamp at time zone 'Pacific/Kiritimati') as a,
  ((now() at time zone 'Pacific/Pago_Pago')::date::timestamp at time zone 'Pacific/Pago_Pago') as b;
grant select on mid to public;

insert into public.products (id, store_id, name, category, price, active) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Camisa', 'C', 1000, true),
  ('a1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'Vieja', 'C', 1000, false);
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 0),
  ('b1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'L', 'Azul', 2),
  ('b1000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'S', 'Azul', 3),
  ('b1000000-0000-0000-0000-000000000004', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'M', 'Rojo', 1);

-- Pedidos de S1 (n = número). Columnas: n, estado, total, pagado, creado, status_changed, vence
insert into public.orders (id, store_id, number, status, total, paid_amount, created_at, status_changed_at, due_date)
select ('d1000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       '51000000-0000-0000-0000-000000000001', n, st::public.order_status, total, paid, created, changed, due
from mid cross join lateral (values
  (1, 'delivered', 1000, 1000, mid.a - interval '10 days',     mid.a,                         null::timestamptz),
  (2, 'delivered',  500,  500, mid.a,                         mid.a - interval '1 second',   null),
  (3, 'reserved',  3000, 1000, mid.a,                         mid.a,                         mid.a + interval '2 days 23 hours'),
  (4, 'reserved',  2000, 2500, mid.a,                         mid.a,                         mid.a + interval '3 days'),
  (5, 'reserved',   800,  100, mid.a,                         mid.a,                         mid.a - interval '1 day' + interval '1 hour'),
  (6, 'reserved',   100,    0, mid.a,                         mid.a,                         null),
  (7, 'quoted',     400,    0, mid.a,                         mid.a,                         null),
  (8, 'cancelled',  100,    0, mid.a - interval '1 second',   mid.a,                         null),
  (9, 'inquiry',    100,    0, mid.a - interval '7 days',     mid.a,                         null),
  (10,'inquiry',    100,    0, mid.a - interval '6 days',     mid.a,                         null)
) as v(n, st, total, paid, created, changed, due);
insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, unit_price, qty)
select '51000000-0000-0000-0000-000000000001', ('d1000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'b1000000-0000-0000-0000-000000000001', 'Camisa', size, 'Azul', 1000, qty
from (values (7, 'M', 2), (7, 'L', 1), (8, 'M', 4), (9, 'XL', 9), (10, 'S', 1)) as i(n, size, qty);

-- Pedidos de S2: una venta justo en su medianoche (hoy) y otra un segundo antes (ayer).
insert into public.orders (id, store_id, number, status, total, paid_amount, created_at, status_changed_at)
select ('d2000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       '52000000-0000-0000-0000-000000000002', n, 'delivered', total, total, changed, changed
from mid cross join lateral (values (1, 70, mid.b), (2, 5, mid.b - interval '1 second')) as v(n, total, changed);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text;
begin execute p_sql; return 'ok';
exception when others then get stacked diagnostics v_msg = message_text; return v_msg;
end $$;
-- Elementos de un arreglo JSON ordenados por una clave, para comparar sin depender del orden.
create function pg_temp.sorted(p_arr jsonb, p_key text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e order by e ->> p_key), '[]'::jsonb) from jsonb_array_elements(p_arr) e $$;
grant execute on all functions in schema pg_temp to public;

-- ============================================================ S1 (zona de la tienda)
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
create temp table r1 as select public.dashboard_metrics('51000000-0000-0000-0000-000000000001') as m;
grant select on r1 to public;

select is((select m ->> 'timezone' from r1), 'Pacific/Kiritimati', 'sin p_tz usa la zona de la tienda');
select is((select m -> 'salesToday' from r1), '{"count": 1, "amount": 1000}'::jsonb,
  'ventas de hoy: solo la entregada desde su medianoche local (la de 1 s antes es de ayer)');
select is((select (m ->> 'reservedCount')::int from r1), 4, '4 apartados');
select is((select (m ->> 'reservedAmount')::int from r1), 5900, 'dinero en apartados = suma de totales');
select is((select (m ->> 'receivable')::int from r1), 2800, 'por cobrar = Σ max(0, total − pagado): un apartado sobrepagado no resta');
select is(
  (select pg_temp.sorted(m -> 'dueSoon', 'number') from r1),
  jsonb_build_array(
    jsonb_build_object('orderId', 'd1000000-0000-0000-0000-000000000003', 'number', 3, 'customerId', null,
      'dueDate', (select a + interval '2 days 23 hours' from mid), 'days', 2, 'balance', 2000),
    jsonb_build_object('orderId', 'd1000000-0000-0000-0000-000000000005', 'number', 5, 'customerId', null,
      'dueDate', (select a - interval '23 hours' from mid), 'days', -1, 'balance', 700)
  ),
  'por vencer: vence en 2 días (borde incluido) y uno vencido (−1); fuera: a 3 días y sin fecha');
select is((select (e ->> 'days')::int from r1, jsonb_array_elements(m -> 'dueSoon') e where e ->> 'number' = '4'), null,
  'apartado a 3 días no aparece');
select is(
  (select pg_temp.sorted(m -> 'topSizes' -> 'today', 'size') from r1),
  '[{"size": "L", "count": 1}, {"size": "M", "count": 2}]'::jsonb,
  'tallas de hoy (cualquier estado, incluida la cotización): M 2, L 1');
select is(
  (select pg_temp.sorted(m -> 'topSizes' -> 'week', 'size') from r1),
  '[{"size": "L", "count": 1}, {"size": "M", "count": 6}, {"size": "S", "count": 1}]'::jsonb,
  '7 días = hoy + 6 anteriores: entra S (hace 6 días) y la cancelada de ayer; XL (hace 7) queda fuera');
select is(
  (select pg_temp.sorted(m -> 'lowStock', 'size') from r1),
  '[{"size": "L", "color": "Azul", "stock": 2, "variantId": "b1000000-0000-0000-0000-000000000002", "productId": "a1000000-0000-0000-0000-000000000001", "productName": "Camisa"},
    {"size": "M", "color": "Azul", "stock": 0, "variantId": "b1000000-0000-0000-0000-000000000001", "productId": "a1000000-0000-0000-0000-000000000001", "productName": "Camisa"}]'::jsonb,
  'stock bajo ≤ 2 (incluye agotadas); excluye stock 3 y productos inactivos');

-- p_tz explícito manda sobre la zona de la tienda
select is((select public.dashboard_metrics('51000000-0000-0000-0000-000000000001', 'Pacific/Pago_Pago') ->> 'timezone'),
  'Pacific/Pago_Pago', 'p_tz explícito se respeta');
select is(
  (select (public.dashboard_metrics('51000000-0000-0000-0000-000000000001', 'Pacific/Pago_Pago') -> 'salesToday' ->> 'count')::int
   = (select count(*)::int from public.orders o where o.store_id = '51000000-0000-0000-0000-000000000001' and o.status = 'delivered'
        and (o.status_changed_at at time zone 'Pacific/Pago_Pago')::date = (now() at time zone 'Pacific/Pago_Pago')::date)),
  true, 'con otra zona, "hoy" cambia con ella (coincide con el cálculo directo)');
select is(pg_temp.err($$ select public.dashboard_metrics('51000000-0000-0000-0000-000000000001', 'Marte/Olimpo') $$),
  'invalid_input', 'zona inexistente');

-- ============================================================ S2 (otra zona, aislada)
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
create temp table r2 as select public.dashboard_metrics('52000000-0000-0000-0000-000000000002') as m;
grant select on r2 to public;
select is((select m ->> 'timezone' from r2), 'Pacific/Pago_Pago', 'S2 usa su propia zona');
select is((select m -> 'salesToday' from r2), '{"count": 1, "amount": 70}'::jsonb,
  'S2: su medianoche local cuenta como hoy y 1 s antes no, sin mezclar con S1');
select is((select m -> 'lowStock' from r2), '[]'::jsonb, 'S2 sin stock bajo: no ve el catálogo de S1');
select is((select m -> 'topSizes' -> 'week' from r2), '[]'::jsonb, 'S2 sin tallas: no ve los pedidos de S1');
select is(pg_temp.err($$ select public.dashboard_metrics('51000000-0000-0000-0000-000000000001') $$), 'forbidden',
  'un miembro de S2 no puede pedir las métricas de S1');

-- ============================================================ Tienda vacía y sin sesión
reset role;
insert into public.stores (id) values ('53000000-0000-0000-0000-000000000003');
-- Rol explícito: desde 11.1 el rol por defecto es 'seller'.
insert into public.store_members (store_id, user_id, role) values
  ('53000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is((select public.dashboard_metrics('53000000-0000-0000-0000-000000000003') - 'today' - 'timezone'),
  '{"dueSoon": [], "lowStock": [], "receivable": 0, "salesToday": {"count": 0, "amount": 0},
    "topSizes": {"week": [], "today": []}, "reservedCount": 0, "reservedAmount": 0}'::jsonb,
  'tienda vacía: ceros y listas vacías (no null)');
select is((select public.dashboard_metrics('53000000-0000-0000-0000-000000000003') ->> 'timezone'), 'America/Managua',
  'zona por defecto de una tienda nueva');
reset role;
set local role anon;
select is(pg_temp.err($$ select public.dashboard_metrics('51000000-0000-0000-0000-000000000001') $$) like '%permission denied%', true,
  'anon no puede ejecutar dashboard_metrics');

select * from finish();
rollback;
