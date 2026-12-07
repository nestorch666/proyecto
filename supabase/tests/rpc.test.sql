-- Pruebas (pgTAP) · 8.2b: funciones atómicas del embudo, ejecutadas COMO usuarios.
-- Ejecutar con `npm run db:test`. La concurrencia real (dos sesiones) está en
-- `supabase/tests/concurrency.sh`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- ------------------------------------------------------------------ Fixtures
insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev'),
  ('dddddddd-0000-0000-0000-00000000000d', 'authenticated', 'authenticated', 'd@test.dev');
insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
insert into public.settings (store_id, store_name, reservation_days) values
  ('51000000-0000-0000-0000-000000000001', 'Tienda 1', 5),
  ('52000000-0000-0000-0000-000000000002', 'Tienda 2', 7);
-- P1: base 10000, mayorista 8000. P2: 5000 sin mayorista.
insert into public.products (id, store_id, name, category, price, wholesale_price) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Camisa', 'Cat', 10000, 8000),
  ('a1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'Gorra', 'Cat', 5000, null),
  ('a2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'Ajena', 'Cat', 1000, null);
insert into public.variants (id, store_id, product_id, size, color, stock, price_override) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5, null),
  ('b1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'L', 'Azul', 1, null),
  ('b1000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'U', 'Negro', 10, null),
  ('b1000000-0000-0000-0000-000000000004', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'S', 'Rojo', 5, 9000),
  ('b2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000009', 'M', 'Azul', 5, null);
insert into public.customers (id, store_id, name, phone, tags) values
  ('c1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Normal', '+50588000001', '{}'),
  ('c1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'Mayor', '+50588000002', '{" Mayorista "}'),
  ('c2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'Ajeno', '+50588000009', '{}');

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
end $$;
-- Código y detalle del error que lanza una sentencia (o 'ok').
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text; v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
  return v_msg || coalesce(' ' || nullif(v_detail, ''), '');
end $$;
create function pg_temp.stock(p_variant uuid) returns integer language sql as $$
  select stock from public.variants where id = p_variant $$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');

-- ============================================== 1. Crear cotización y precios
select lives_ok($$ select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"whatsapp","customerId":"c1000000-0000-0000-0000-000000000001",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":1},
             {"variantId":"b1000000-0000-0000-0000-000000000003","qty":1}],
    "deliveryFee":2000}') $$, 'crea una cotización');

select is((select number from public.orders order by created_at, number limit 1), 1, 'primer pedido: número 1');
select is((select status::text from public.orders where number = 1), 'quoted', 'estado por defecto: quoted');
select is((select total from public.orders where number = 1), 17000::bigint, 'total = 10000 + 5000 + 2000 de delivery');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 5, 'cotizar no toca stock');
select is((select count(*)::int from public.order_items where product_name = 'Camisa'), 1, 'guarda el snapshot de la línea');
select is((select position::int from public.order_items where product_name = 'Gorra'), 1, 'conserva el orden de las líneas');

-- Mayorista por cantidad (3 prendas) y por etiqueta (con espacios/mayúsculas); override gana.
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":3}]}');
select is((select total from public.orders where number = 2), 24000::bigint, '3 prendas → precio mayorista (3 × 8000)');
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","customerId":"c1000000-0000-0000-0000-000000000002",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":1}]}');
select is((select total from public.orders where number = 3), 8000::bigint, 'cliente con etiqueta mayorista → 8000');
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","customerId":"c1000000-0000-0000-0000-000000000002",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000004","qty":1},
             {"variantId":"b1000000-0000-0000-0000-000000000003","qty":1}]}');
select is((select total from public.orders where number = 4), 14000::bigint, 'priceOverride (9000) gana; sin mayorista usa base (5000)');

-- Descuentos: porcentaje redondeado y tope al subtotal.
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","items":[{"variantId":"b1000000-0000-0000-0000-000000000003","qty":1}],
    "discount":{"type":"percent","value":12.5}}');
select is((select discount from public.orders where number = 5), 625::bigint, '12.5% de 5000 = 625');
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","items":[{"variantId":"b1000000-0000-0000-0000-000000000003","qty":1}],
    "deliveryFee":1000,"discount":{"type":"amount","value":999999}}');
select is((select total from public.orders where number = 6), 1000::bigint, 'el descuento no supera el subtotal (total = delivery)');

-- ================================================== 2. Crear apartando / stock
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"instagram","status":"reserved",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":2}],
    "initialPayment":{"amount":4000,"method":"efectivo"}}');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 3, 'crear apartado descuenta stock');
select is((select paid_amount from public.orders where number = 7), 4000::bigint, 'abono inicial registrado en el pedido');
select is((select count(*)::int from public.payments where amount = 4000), 1, 'abono inicial crea el pago');
select ok((select due_date from public.orders where number = 7) between now() + interval '4 days 23 hours' and now() + interval '5 days 1 hour',
  'dueDate = hoy + reservation_days de la tienda (5)');

-- Sin stock: nada cambia (ni pedido, ni número, ni stock, ni pago).
select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"whatsapp","status":"reserved",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000003","qty":2},
             {"variantId":"b1000000-0000-0000-0000-000000000002","qty":2}],
    "initialPayment":{"amount":100,"method":"otro"}}') $$),
  'insufficient_stock {"shortages": [{"available": 1, "requested": 2, "variantId": "b1000000-0000-0000-0000-000000000002"}]}',
  'apartar sin stock: insufficient_stock con el detalle');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000003'), 10, 'fallo: la variante con stock suficiente no se descuenta');
select is((select count(*)::int from public.orders), 7, 'fallo: no se crea el pedido');
select is((select last_order_number from public.stores where id = '51000000-0000-0000-0000-000000000001'), 7, 'fallo: el correlativo no avanza (sin huecos)');
select is((select count(*)::int from public.payments), 1, 'fallo: no se crea el pago');

select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"whatsapp","items":[{"variantId":"b1000000-0000-0000-0000-000000000003","qty":1}],
    "initialPayment":{"amount":5001,"method":"otro"}}') $$),
  'invalid_payment El abono supera el total', 'abono inicial mayor al total');

-- Entrar directo como entregado descuenta en ese momento.
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","status":"delivered","items":[{"variantId":"b1000000-0000-0000-0000-000000000003","qty":3}]}');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000003'), 7, 'crear entregado descuenta stock');

-- ===================================================== 3. Transiciones y stock
-- Pedido 1 (quoted: M×1 + gorra×1). Apartar descuenta.
select public.transition_order((select id from public.orders where number = 1), 'reserved');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 2, 'quoted → reserved descuenta');
select is((select status::text from public.orders where number = 1), 'reserved', 'estado reserved');
select ok((select due_date from public.orders where number = 1) is not null, 'apartar fija dueDate');
-- Entregar desde apartado no vuelve a tocar stock.
select public.transition_order((select id from public.orders where number = 1), 'delivered');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 2, 'reserved → delivered no toca stock');
-- Pedido 7 (reservado M×2) cancelado devuelve.
select public.transition_order((select id from public.orders where number = 7), 'cancelled');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 4, 'reserved → cancelled devuelve stock');
-- Entrega directa desde cotización descuenta (pedido 3: M×1).
select public.transition_order((select id from public.orders where number = 3), 'delivered');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 3, 'quoted → delivered descuenta');
-- Cancelar una cotización no toca stock (pedido 2: M×3).
select public.transition_order((select id from public.orders where number = 2), 'cancelled');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000001'), 3, 'quoted → cancelled no toca stock');

select is(pg_temp.err($$ select public.transition_order((select id from public.orders where number = 3), 'reserved') $$),
  'invalid_transition {"to": "reserved", "from": "delivered"}', 'delivered es final');
select is(pg_temp.err($$ select public.transition_order((select id from public.orders where number = 2), 'quoted') $$),
  'invalid_transition {"to": "quoted", "from": "cancelled"}', 'cancelled es final');
-- Apartar sin stock suficiente (pedido 4 incluye S/Rojo×1 y gorra×1; se vacía la gorra).
update public.variants set stock = 0 where id = 'b1000000-0000-0000-0000-000000000003';
select is(pg_temp.err($$ select public.transition_order((select id from public.orders where number = 4), 'reserved') $$) like 'insufficient_stock%', true,
  'transition a reserved sin stock → insufficient_stock');
select is(pg_temp.stock('b1000000-0000-0000-0000-000000000004'), 5, 'fallo: la otra variante del pedido no se descuenta');
select is((select status::text from public.orders where number = 4), 'quoted', 'fallo: el pedido conserva su estado');

-- ====================================================================== 4. Abonos
select public.add_payment((select id from public.orders where number = 4), 4000, 'transferencia');
select is((select paid_amount from public.orders where number = 4), 4000::bigint, 'abono suma al pedido');
select is((select count(*)::int from public.payments where method = 'transferencia'), 1, 'abono crea el pago');
select is(pg_temp.err($$ select public.add_payment((select id from public.orders where number = 4), 10001, 'otro') $$),
  'invalid_payment El abono supera el saldo', 'abono mayor al saldo (14000 − 4000)');
select is(pg_temp.err($$ select public.add_payment((select id from public.orders where number = 2), 100, 'otro') $$),
  'invalid_payment El pedido está cancelado', 'no se abona a un pedido cancelado');
select is(pg_temp.err($$ select public.add_payment((select id from public.orders where number = 4), 0, 'otro') $$),
  'invalid_payment El abono debe ser mayor a 0', 'abono debe ser > 0');

-- ================================================================ 5. update_order
select public.update_order((select id from public.orders where number = 4),
  '{"channel":"facebook","items":[{"variantId":"b1000000-0000-0000-0000-000000000004","qty":1}]}');
select is((select number from public.orders where id = (select order_id from public.order_items where product_name = 'Camisa' and color = 'Rojo' limit 1)), 4,
  'update conserva el número');
select is((select count(*)::int from public.order_items where order_id = (select id from public.orders where number = 4)), 1,
  'update reemplaza las líneas');
select is((select paid_amount from public.orders where number = 4), 4000::bigint, 'update conserva lo abonado');
select is(pg_temp.err($$ select public.update_order((select id from public.orders where number = 3), '{"channel":"tienda","items":[]}') $$) like 'invalid_transition%', true,
  'no se edita un pedido entregado');

-- ======================================================= 6. Seguridad entre tiendas
select is(pg_temp.err($$ select public.create_order('52000000-0000-0000-0000-000000000002', '{"channel":"tienda","items":[]}') $$),
  'forbidden', 'no crea pedidos en otra tienda');
select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","items":[{"variantId":"b2000000-0000-0000-0000-000000000009","qty":1}]}') $$),
  'not_found variant', 'no usa variantes de otra tienda');
select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","customerId":"c2000000-0000-0000-0000-000000000009","items":[]}') $$),
  'not_found customer', 'no usa clientes de otra tienda');

select pg_temp.reset_role();
insert into public.orders (id, store_id, number, total) values
  ('d2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 1, 1000);
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is(pg_temp.err($$ select public.transition_order('d2000000-0000-0000-0000-000000000009', 'cancelled') $$),
  'not_found order', 'no transiciona pedidos de otra tienda (mismo error que si no existiera)');
select is(pg_temp.err($$ select public.add_payment('d2000000-0000-0000-0000-000000000009', 100, 'otro') $$),
  'not_found order', 'no abona a pedidos de otra tienda');

select pg_temp.reset_role();
select pg_temp.act_as('dddddddd-0000-0000-0000-00000000000d');
select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001', '{"channel":"tienda","items":[]}') $$),
  'forbidden', 'usuario sin tienda no crea pedidos');
select pg_temp.reset_role();
set local role anon;
select is(pg_temp.err($$ select public.create_order('51000000-0000-0000-0000-000000000001', '{"channel":"tienda","items":[]}') $$) like '%permission denied%', true,
  'anon no puede ejecutar las funciones');

select * from finish();
rollback;
