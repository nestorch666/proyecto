-- Pruebas de seguridad (pgTAP) · 8.2a: aislamiento por tienda y privilegios mínimos.
-- Ejecutar con `npm run db:test` (supabase test db). Cada prueba se hace COMO el usuario
-- (rol `authenticated` + `request.jwt.claims`), no como superusuario.
begin;
create extension if not exists pgtap with schema extensions;
select plan(72);

-- ------------------------------------------------------------------ Fixtures
-- Tiendas: S1 (dueño A, vendedora C) y S2 (dueño B). D no pertenece a ninguna.
insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev'),
  ('cccccccc-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', 'c@test.dev'),
  ('dddddddd-0000-0000-0000-00000000000d', 'authenticated', 'authenticated', 'd@test.dev');

insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'seller'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
insert into public.settings (store_id, store_name) values
  ('51000000-0000-0000-0000-000000000001', 'Tienda 1'),
  ('52000000-0000-0000-0000-000000000002', 'Tienda 2');
insert into public.products (id, store_id, name, category, price) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'P1', 'Cat', 1000),
  ('a2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'P2', 'Cat', 2000);
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5),
  ('b2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002', 'M', 'Azul', 5);
insert into public.customers (id, store_id, name, phone) values
  ('c1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cli 1', '+50588000001'),
  ('c2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'Cli 2', '+50588000002');
insert into public.orders (id, store_id, number, customer_id, total) values
  ('d1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 1, 'c1000000-0000-0000-0000-000000000001', 1000),
  ('d2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 1, 'c2000000-0000-0000-0000-000000000002', 2000);
insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, unit_price, qty) values
  ('51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', 'P1', 'M', 'Azul', 1000, 1),
  ('52000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'b2000000-0000-0000-0000-000000000002', 'P2', 'M', 'Azul', 2000, 1);
insert into public.payments (store_id, order_id, amount) values
  ('51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 100),
  ('52000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 200);

-- Suplantar a un usuario: rol `authenticated` + claims JWT (lo que hace PostgREST).
create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
-- Cuántas filas afectó un UPDATE/DELETE (RLS filtra en silencio).
create function pg_temp.affected(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'with r as (' || p_sql || ' returning 1) select count(*) from r' into n;
  return n;
end $$;
grant execute on all functions in schema pg_temp to public;

-- =================================================== 1. Estructura de seguridad
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'toda tabla de public tiene RLS activada');
select is(
  (select count(*)::int from (select tablename from pg_policies where schemaname = 'public'
    group by tablename having bool_or(cmd = 'SELECT')) t),
  11, 'las 11 tablas tienen política de lectura (incluye store_invitations 11.1 y activity_log 11.2)');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public'
    and (roles <> '{authenticated}'::name[])),
  0, 'ninguna política aplica a anon ni a public');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and cmd = 'DELETE'
    and tablename <> 'store_members'),
  0, 'no hay DELETE salvo en store_members');

-- ============================================================ 2. Sin sesión (anon)
select pg_temp.act_anon();
select throws_ok('select count(*) from public.products', '42501', null, 'anon no lee products');
select throws_ok('select count(*) from public.orders', '42501', null, 'anon no lee orders');
select throws_ok('select count(*) from public.stores', '42501', null, 'anon no lee stores');
select throws_ok('select count(*) from public.store_members', '42501', null, 'anon no lee store_members');
select throws_ok(
  $$insert into public.products (store_id, name, category, price) values ('51000000-0000-0000-0000-000000000001', 'X', 'C', 1)$$,
  '42501', null, 'anon no inserta productos');
select throws_ok('select public.is_store_member(''51000000-0000-0000-0000-000000000001'')',
  '42501', null, 'anon no puede llamar a is_store_member');
reset role;

-- ====================================== 3. Usuario autenticado SIN tienda (D)
select pg_temp.act_as('dddddddd-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.stores), 0, 'D sin tienda: no ve tiendas');
select is((select count(*)::int from public.products), 0, 'D sin tienda: no ve productos');
select is((select count(*)::int from public.customers), 0, 'D sin tienda: no ve clientes');
select is((select count(*)::int from public.orders), 0, 'D sin tienda: no ve pedidos');
select is((select count(*)::int from public.store_members), 0, 'D sin tienda: no ve miembros');
select throws_ok(
  $$insert into public.products (store_id, name, category, price) values ('51000000-0000-0000-0000-000000000001', 'X', 'C', 1)$$,
  '42501', null, 'D no inserta productos en S1');
select is(public.is_store_member('51000000-0000-0000-0000-000000000001'), false, 'D no es miembro de S1');
reset role;

-- ============================ 4. Dueño A (S1): ve lo suyo y nada de S2
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.stores), 1, 'A ve solo su tienda');
select is((select id from public.stores), '51000000-0000-0000-0000-000000000001'::uuid, 'la tienda visible es S1');
select is((select count(*)::int from public.settings where store_id <> '51000000-0000-0000-0000-000000000001'), 0, 'A no ve ajustes de S2');
select is((select count(*)::int from public.products where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve productos de S2');
select is((select count(*)::int from public.variants where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve variantes de S2');
select is((select count(*)::int from public.customers where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve clientes de S2');
select is((select count(*)::int from public.orders where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve pedidos de S2');
select is((select count(*)::int from public.order_items where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve líneas de S2');
select is((select count(*)::int from public.payments where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve pagos de S2');
select is((select count(*)::int from public.store_members where store_id = '52000000-0000-0000-0000-000000000002'), 0, 'A no ve miembros de S2');
select is((select count(*)::int from public.products), 1, 'A ve sus productos');
select is((select count(*)::int from public.orders), 1, 'A ve sus pedidos');
select is((select count(*)::int from public.store_members), 2, 'A ve a los miembros de su tienda (A y C)');

-- Escritura sobre S2: RLS filtra en silencio (0 filas) o rechaza (42501).
select is(pg_temp.affected($$update public.products set name = 'hack' where store_id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'A no modifica productos de S2');
select is(pg_temp.affected($$update public.variants set stock = 999 where store_id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'A no modifica stock de S2');
select is(pg_temp.affected($$update public.customers set name = 'hack' where store_id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'A no modifica clientes de S2');
select is(pg_temp.affected($$update public.settings set store_name = 'hack' where store_id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'A no modifica ajustes de S2');
select is(pg_temp.affected($$update public.stores set timezone = 'UTC' where id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'A no modifica la tienda S2');
select throws_ok(
  $$insert into public.products (store_id, name, category, price) values ('52000000-0000-0000-0000-000000000002', 'X', 'C', 1)$$,
  '42501', null, 'A no inserta productos en S2');
select throws_ok(
  $$insert into public.customers (store_id, name, phone) values ('52000000-0000-0000-0000-000000000002', 'X', '+50588123456')$$,
  '42501', null, 'A no inserta clientes en S2');
select throws_ok(
  $$insert into public.store_members (store_id, user_id) values ('52000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a')$$,
  '42501', null, 'A no puede auto-agregarse como miembro de S2');
select throws_ok(
  $$insert into public.variants (store_id, product_id, size, color) values ('51000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002', 'S', 'Rojo')$$,
  '23503', null, 'A no cuelga una variante de S1 de un producto de S2 (FK compuesta)');

-- Cambiar de tienda una fila propia no está permitido (store_id no es actualizable).
select throws_ok(
  $$update public.products set store_id = '52000000-0000-0000-0000-000000000002' where id = 'a1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A no mueve un producto a S2 (sin privilegio sobre store_id)');

-- Pedidos, líneas y pagos: solo lectura para el cliente.
select throws_ok(
  $$insert into public.orders (store_id, number, total) values ('51000000-0000-0000-0000-000000000001', 99, 0)$$,
  '42501', null, 'A no inserta pedidos directamente');
select throws_ok($$update public.orders set paid_amount = 1000 where id = 'd1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A no altera lo pagado de un pedido');
select throws_ok($$update public.orders set status = 'delivered' where id = 'd1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A no cambia el estado de un pedido sin la RPC');
select throws_ok($$delete from public.orders$$, '42501', null, 'A no borra pedidos');
select throws_ok(
  $$insert into public.payments (store_id, order_id, amount) values ('51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 1)$$,
  '42501', null, 'A no inserta pagos directamente');
select throws_ok(
  $$insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, unit_price, qty) values ('51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', 'x', 'M', 'Azul', 1, 1)$$,
  '42501', null, 'A no inserta líneas directamente');
select throws_ok($$update public.stores set last_order_number = 0 where id = '51000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A no reinicia el correlativo de pedidos');
select throws_ok($$delete from public.products$$, '42501', null, 'A no borra productos');
select throws_ok($$delete from public.customers$$, '42501', null, 'A no borra clientes');

-- Lo que sí puede hacer el dueño.
select is(pg_temp.affected($$update public.stores set timezone = 'America/Mexico_City' where id = '51000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'A (dueño) cambia la zona horaria de S1');
select is(pg_temp.affected($$update public.settings set store_name = 'Mi Tienda' where store_id = '51000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'A edita los ajustes de S1');
-- 11.1: el personal ya NO se escribe directo; solo con invite_member/set_member_role/...
select throws_ok(
  $$insert into public.store_members (store_id, user_id, role) values ('51000000-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-00000000000d', 'seller')$$,
  '42501', null, 'A (dueño) no inserta miembros directamente (11.1: solo con funciones)');
select throws_ok($$update public.store_members set role = 'seller' where user_id = 'cccccccc-0000-0000-0000-00000000000c'$$,
  '42501', null, 'A (dueño) no cambia roles directamente (11.1)');
select throws_ok($$delete from public.store_members where user_id = 'cccccccc-0000-0000-0000-00000000000c'$$,
  '42501', null, 'A (dueño) no borra miembros directamente (11.1)');
reset role;

-- ============================ 5. Vendedora C (S1): vende, consulta el catálogo, no lo edita (11.1)
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.products), 1, 'C ve el catálogo de S1');
select throws_ok(
  $$insert into public.products (store_id, name, category, price) values ('51000000-0000-0000-0000-000000000001', 'Nuevo', 'C', 5)$$,
  '42501', null, 'C (vendedora) no crea productos (11.1)');
select is(pg_temp.affected($$update public.products set price = 1 where store_id = '51000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'C (vendedora) no cambia precios (11.1)');
select is(pg_temp.affected($$update public.customers set notes = 'vip' where store_id = '51000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'C edita clientes de S1');
select is(pg_temp.affected($$update public.variants set stock = 7 where id = 'b1000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'C (vendedora) no ajusta el stock a mano (11.1)');
select is(pg_temp.affected($$update public.settings set store_name = 'hack' where store_id = '51000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'C (vendedora) no edita los ajustes (11.1: solo la dueña)');
select is(pg_temp.affected($$update public.stores set timezone = 'UTC' where id = '51000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'C no cambia la zona horaria (solo el dueño)');
select is((select count(*)::int from public.store_members), 1, 'C solo ve su propia membresía (11.1)');
select throws_ok(
  $$insert into public.store_members (store_id, user_id) values ('51000000-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-00000000000d')$$,
  '42501', null, 'C no agrega miembros');
select throws_ok($$update public.store_members set role = 'owner' where user_id = 'cccccccc-0000-0000-0000-00000000000c'$$,
  '42501', null, 'C no se asciende a dueño');
select throws_ok($$delete from public.store_members where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$,
  '42501', null, 'C no quita al dueño');
reset role;

-- ============================ 6. Dueño B (S2): su tienda sigue intacta y aislada
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.products where store_id = '51000000-0000-0000-0000-000000000001'), 0, 'B no ve productos de S1');
select is((select count(*)::int from public.orders), 1, 'B ve solo su pedido');
select is((select name from public.products), 'P2', 'B ve su producto sin alteraciones');
reset role;

-- Nada de lo intentado por A, C o D modificó datos de S2 (comprobado como superusuario).
select is((select name from public.products where id = 'a2000000-0000-0000-0000-000000000002'), 'P2', 'el producto de S2 sigue igual');
select is((select stock from public.variants where id = 'b2000000-0000-0000-0000-000000000002'), 5, 'el stock de S2 sigue igual');
select is((select store_name from public.settings where store_id = '52000000-0000-0000-0000-000000000002'), 'Tienda 2', 'los ajustes de S2 siguen igual');
select is((select count(*)::int from public.store_members where store_id = '52000000-0000-0000-0000-000000000002'), 1, 'los miembros de S2 siguen igual');

select * from finish();
rollback;
