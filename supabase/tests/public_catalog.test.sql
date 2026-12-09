-- Pruebas (pgTAP) · 9.5: catálogo público (public_catalog, submit_catalog_request),
-- mark_order_seen y set_order_customer, ejecutadas COMO anónimo y como usuarios.
begin;
create extension if not exists pgtap with schema extensions;
select plan(77);

-- ------------------------------------------------------------------ Fixtures
insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev');
insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002'),
  ('53000000-0000-0000-0000-000000000003');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
-- T1 activa (con WhatsApp), T2 activa (la de las inundaciones), T3 apagada.
insert into public.settings (store_id, store_name, currency, locale, catalog_enabled, slug, whatsapp_phone) values
  ('51000000-0000-0000-0000-000000000001', 'Casa Urbana', 'NIO', 'es-NI', true, 'casa-urbana', '+50588880000'),
  ('52000000-0000-0000-0000-000000000002', 'Otra Tienda', 'USD', 'es-US', true, 'otra-tienda', null),
  ('53000000-0000-0000-0000-000000000003', 'Apagada', 'NIO', 'es-NI', false, 'apagada', null);
-- P1 con foto y mayorista; P2 inactiva; P9 de otra tienda.
insert into public.products (id, store_id, name, category, price, wholesale_price, active, photo_url, created_at) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Camisa', 'Camisas', 10000, 8000, true, 'https://x.test/c.webp', now() - interval '1 day'),
  ('a1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'Oculta', 'Camisas', 5000, null, false, null, now()),
  ('a1000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000001', 'Gorra', 'Gorras', 5000, null, true, null, now() - interval '2 days'),
  ('a2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'Ajena', 'Cat', 1000, null, true, null, now());
insert into public.variants (id, store_id, product_id, size, color, stock, price_override) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5, null),
  ('b1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'L', 'Azul', 0, 9000),
  ('b1000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'M', 'Rojo', 4, null),
  ('b1000000-0000-0000-0000-000000000004', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'U', 'Negro', 2, null),
  ('b2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000009', 'M', 'Verde', 9, null);
insert into public.customers (id, store_id, name, phone) values
  ('c1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Clienta Guardada', '+50577001122'),
  ('c2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'Cliente Ajeno', '+50577009999');

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin execute 'reset role'; end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text; v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
  return v_msg || coalesce(' ' || nullif(v_detail, ''), '');
end $$;
-- Solicitud de ejemplo: p_items es el arreglo JSON de líneas.
create function pg_temp.req(p_name text, p_phone text, p_items text, p_website text default '')
returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'phone', p_phone, 'items', p_items::jsonb, 'website', p_website)
$$;
grant execute on all functions in schema pg_temp to public;

-- ------------------------------------------------------- Anónimo: sin tablas
select pg_temp.act_anon();
select is(pg_temp.err($q$select count(*) from public.settings$q$), 'permission denied for table settings',
  'anónimo no lee ajustes');
select is(pg_temp.err($q$select count(*) from public.products$q$), 'permission denied for table products',
  'anónimo no lee prendas');
select is(pg_temp.err($q$select count(*) from public.orders$q$), 'permission denied for table orders',
  'anónimo no lee pedidos');
select is(pg_temp.err($q$select count(*) from public.customers$q$), 'permission denied for table customers',
  'anónimo no lee clientes');
select is(pg_temp.err($q$insert into public.orders (store_id, number, total) values ('51000000-0000-0000-0000-000000000001', 99, 1)$q$),
  'permission denied for table orders', 'anónimo no escribe pedidos');
select pg_temp.reset_role();
select is(
  (select array_agg(routine_name::text order by routine_name)
   from information_schema.routine_privileges
   where grantee = 'anon' and routine_schema = 'public' and privilege_type = 'EXECUTE'),
  array['public_catalog', 'submit_catalog_request'],
  'anónimo solo puede ejecutar las 2 funciones públicas');
select is(
  (select array_agg(routine_name::text order by routine_name)
   from information_schema.routine_privileges
   where grantee = 'anon' and routine_schema = 'app_private' and privilege_type = 'EXECUTE'),
  null, 'anónimo no ejecuta nada de app_private');

-- ----------------------------------------------------------- public_catalog
select pg_temp.act_anon();
select is(
  (public.public_catalog('casa-urbana') - 'products'),
  '{"storeName":"Casa Urbana","currency":"NIO","locale":"es-NI","whatsappPhone":"+50588880000"}'::jsonb,
  'catálogo: tienda, moneda y WhatsApp');
select is(
  (select jsonb_agg(p ->> 'name') from jsonb_array_elements(public.public_catalog('casa-urbana') -> 'products') p),
  '["Camisa","Gorra"]'::jsonb,
  'catálogo: solo prendas activas, la más nueva primero');
select is(
  (select p -> 'variants' from jsonb_array_elements(public.public_catalog('casa-urbana') -> 'products') p where p ->> 'name' = 'Camisa'),
  '[{"id":"b1000000-0000-0000-0000-000000000001","size":"M","color":"Azul","available":true},
    {"id":"b1000000-0000-0000-0000-000000000002","size":"L","color":"Azul","available":false}]'::jsonb,
  'catálogo: variantes con disponible/agotado, sin stock');
select is(
  (select p - 'variants' from jsonb_array_elements(public.public_catalog('casa-urbana') -> 'products') p where p ->> 'name' = 'Camisa'),
  '{"id":"a1000000-0000-0000-0000-000000000001","name":"Camisa","category":"Camisas","photoUrl":"https://x.test/c.webp","price":10000}'::jsonb,
  'catálogo: solo campos públicos (precio de venta, sin mayorista)');
select is(
  (select p -> 'photoUrl' from jsonb_array_elements(public.public_catalog('casa-urbana') -> 'products') p where p ->> 'name' = 'Gorra'),
  null, 'catálogo: sin foto no hay campo photoUrl');
select is(public.public_catalog('otra-tienda') ? 'whatsappPhone', false,
  'catálogo: sin WhatsApp no hay campo whatsappPhone');
select is(
  (select count(*)::int from jsonb_array_elements(public.public_catalog('otra-tienda') -> 'products')),
  1, 'catálogo: una tienda no muestra prendas de otra');
select is(pg_temp.err($q$select public.public_catalog('no-existe')$q$), 'not_found catalog',
  'catálogo: link inexistente');
select is(pg_temp.err($q$select public.public_catalog('apagada')$q$), 'not_found catalog',
  'catálogo: tienda apagada responde igual que inexistente');
select is(pg_temp.err($q$select public.public_catalog(null)$q$), 'not_found catalog',
  'catálogo: link nulo');

-- ---------------------------------------------------- submit_catalog_request
select is(
  public.submit_catalog_request('casa-urbana',
    pg_temp.req('  Ana Visitante ', '+50577001133', $j$[
      {"variantId":"b1000000-0000-0000-0000-000000000001","pack":"dozen","packCount":2},
      {"variantId":"b1000000-0000-0000-0000-000000000002","pack":"unit","packCount":1}
    ]$j$)),
  '{"orderNumber":"#0001"}'::jsonb, 'solicitud: devuelve el número de pedido');
select pg_temp.reset_role();
select is(
  (select row(status, channel, total, paid_amount, contact_name, contact_phone, customer_id, seen_at)::text
   from public.orders where store_id = '51000000-0000-0000-0000-000000000001' and number = 1),
  '(inquiry,catalogo,249000,0,"Ana Visitante",+50577001133,,)',
  'solicitud: pedido Preguntó, canal catálogo, contacto recortado, sin cliente ni vista');
select is(
  (select jsonb_agg(jsonb_build_object('p', product_name, 'size', size, 'price', unit_price, 'qty', qty, 'pack', pack, 'n', pack_count) order by position)
   from public.order_items i join public.orders o on o.id = i.order_id
   where o.store_id = '51000000-0000-0000-0000-000000000001' and o.number = 1),
  '[{"p":"Camisa","size":"M","price":10000,"qty":24,"pack":"dozen","n":2},
    {"p":"Camisa","size":"L","price":9000,"qty":1,"pack":"unit","n":1}]'::jsonb,
  'solicitud: prendas con precio de venta (o priceOverride), unidades y presentación');
select set_config('t.o1', (select id::text from public.orders
  where store_id = '51000000-0000-0000-0000-000000000001' and number = 1), false);
select is((select stock from public.variants where id = 'b1000000-0000-0000-0000-000000000001'), 5,
  'solicitud: no aparta stock (aunque pida más de lo que hay)');
select is((select last_order_number from public.stores where id = '51000000-0000-0000-0000-000000000001'), 1,
  'solicitud: usa el correlativo de la tienda');

-- Cliente existente: se vincula por teléfono sin modificarlo.
select pg_temp.act_anon();
select is(
  public.submit_catalog_request('casa-urbana',
    pg_temp.req('Nombre Distinto', '+50577001122',
      '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"third","packCount":1}]')),
  '{"orderNumber":"#0002"}'::jsonb, 'cliente existente: solicitud aceptada');
select pg_temp.reset_role();
select is(
  (select customer_id::text || '/' || contact_name from public.orders
   where store_id = '51000000-0000-0000-0000-000000000001' and number = 2),
  'c1000000-0000-0000-0000-000000000001/Nombre Distinto',
  'cliente existente: pedido vinculado y con el nombre que escribió');
select is((select name from public.customers where id = 'c1000000-0000-0000-0000-000000000001'),
  'Clienta Guardada', 'cliente existente: sus datos no se modifican');

-- Campo trampa: responde como si funcionara, no guarda ni gasta número.
select pg_temp.act_anon();
select is(
  public.submit_catalog_request('casa-urbana',
    pg_temp.req('Bot Spam', '+50577002222',
      '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1}]', 'http://spam.test')),
  '{"orderNumber":"#0003"}'::jsonb, 'trampa: responde con un número creíble');
select pg_temp.reset_role();
select is(
  (select count(*)::int from public.orders where contact_phone = '+50577002222')
  || '/' || (select last_order_number from public.stores where id = '51000000-0000-0000-0000-000000000001'),
  '0/2', 'trampa: no se guarda nada ni se gasta un número');

-- Validaciones.
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.submit_catalog_request('no-existe', '{}'::jsonb)$q$),
  'not_found catalog', 'validación: link inexistente');
select is(pg_temp.err($q$select public.submit_catalog_request('apagada', '{}'::jsonb)$q$),
  'not_found catalog', 'validación: tienda apagada');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', null)$q$),
  'invalid_input Solicitud inválida', 'validación: solicitud nula');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('A', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1}]'))$q$),
  'invalid_input Escribe tu nombre (2 a 60 letras)', 'validación: nombre muy corto');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req(repeat('x', 61), '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1}]'))$q$),
  'invalid_input Escribe tu nombre (2 a 60 letras)', 'validación: nombre muy largo');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '7700-1122',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1}]'))$q$),
  'invalid_input Revisa tu número de teléfono', 'validación: teléfono sin formato E.164');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333', '[]'))$q$),
  'invalid_input Elige entre 1 y 10 prendas', 'validación: sin prendas');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  (select jsonb_agg(jsonb_build_object('variantId', 'b1000000-0000-0000-0000-000000000001', 'pack', 'unit', 'packCount', 1))::text
   from generate_series(1, 11))))$q$),
  'invalid_input Elige entre 1 y 10 prendas', 'validación: más de 10 líneas');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":21}]'))$q$),
  'invalid_input Revisa las prendas y cantidades', 'validación: más de 20 presentaciones');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":0}]'))$q$),
  'invalid_input Revisa las prendas y cantidades', 'validación: cero presentaciones');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1.5}]'))$q$),
  'invalid_input Revisa las prendas y cantidades', 'validación: cantidad no entera');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"gruesa","packCount":1}]'))$q$),
  'invalid_input Revisa las prendas y cantidades', 'validación: presentación desconocida');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"no-es-uuid","pack":"unit","packCount":1}]'))$q$),
  'invalid_input Revisa las prendas y cantidades', 'validación: variante que no es uuid');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"dozen","packCount":20},
    {"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$),
  'invalid_input Máximo 240 prendas por solicitud', 'validación: más de 240 prendas');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"dozen","packCount":20}]'))$q$),
  'ok', 'validación: exactamente 240 prendas sí entra (aunque pida más que el stock)');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', '{"name":"Ana","phone":"+50577003344","items":[{"variantId":"b1000000-0000-0000-0000-000000000001","pack":"unit","packCount":1}]}'::jsonb)$q$),
  'ok', 'validación: el campo trampa puede faltar');

-- Variantes que no se pueden pedir.
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577004444',
  '[{"variantId":"b2000000-0000-0000-0000-000000000009","pack":"unit","packCount":1}]'))$q$),
  'not_found variant', 'tienda ajena: no se pueden pedir prendas de otra tienda');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577004444',
  '[{"variantId":"b1000000-0000-0000-0000-000000000003","pack":"unit","packCount":1}]'))$q$),
  'not_found variant', 'prenda inactiva: no se puede pedir');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577004444',
  '[{"variantId":"b1000000-0000-0000-0000-000000000099","pack":"unit","packCount":1}]'))$q$),
  'not_found variant', 'variante inexistente');
select pg_temp.reset_role();
select is((select count(*)::int from public.orders where contact_phone = '+50577004444'), 0,
  'una solicitud rechazada no deja pedido');
select is((select last_order_number from public.stores where id = '51000000-0000-0000-0000-000000000001'), 4,
  'una solicitud rechazada no gasta número (4 = 2 + 240 prendas + sin trampa)');

-- Límite por teléfono: 3 por hora. (+50577003333 ya hizo 1 con 240 prendas.)
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$), 'ok', 'límite: 2.ª del teléfono');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$), 'ok', 'límite: 3.ª del teléfono');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$),
  'rate_limited phone', 'límite: la 4.ª en una hora se rechaza');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Otra', '+50577005555',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$), 'ok',
  'límite: otro teléfono sigue pudiendo');
select pg_temp.reset_role();
-- Las de hace más de una hora no cuentan.
update public.orders set created_at = now() - interval '2 hours' where contact_phone = '+50577003333';
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577003333',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$), 'ok',
  'límite: pasada la hora vuelve a poder');

-- Límite por tienda: 60 por hora aunque cambien de teléfono.
select pg_temp.reset_role();
insert into public.orders (store_id, number, status, channel, total, contact_name, contact_phone)
select '52000000-0000-0000-0000-000000000002', g, 'inquiry', 'catalogo', 1000, 'Bot ' || g, '+5057700' || lpad(g::text, 4, '0')
from generate_series(1, 60) g;
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.submit_catalog_request('otra-tienda', pg_temp.req('Ana', '+50577009000',
  '[{"variantId":"b2000000-0000-0000-0000-000000000009","pack":"unit","packCount":1}]'))$q$),
  'rate_limited store', 'límite: tope por hora de la tienda');
select is(pg_temp.err($q$select public.submit_catalog_request('casa-urbana', pg_temp.req('Ana', '+50577009000',
  '[{"variantId":"b1000000-0000-0000-0000-000000000004","pack":"unit","packCount":1}]'))$q$),
  'ok', 'límite: el tope de una tienda no afecta a otra');

-- ----------------------------------------------------------- mark_order_seen
select pg_temp.reset_role();
-- Fecha antigua de referencia (sin el trigger, que la pondría en now()).
alter table public.orders disable trigger orders_set_updated_at;
update public.orders set updated_at = '2026-01-01T00:00:00Z' where store_id = '51000000-0000-0000-0000-000000000001' and number = 1;
alter table public.orders enable trigger orders_set_updated_at;
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.mark_order_seen(gen_random_uuid())$q$), 'permission denied for function mark_order_seen',
  'vista: anónimo no ejecuta la función');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is(pg_temp.err(format($q$select public.mark_order_seen(%L)$q$, current_setting('t.o1')::uuid)),
  'not_found order', 'vista: miembro de otra tienda recibe not_found');
select is(pg_temp.err($q$select public.mark_order_seen(gen_random_uuid())$q$), 'not_found order', 'vista: pedido inexistente');
select pg_temp.reset_role();
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is((select seen_at from public.orders where store_id = '51000000-0000-0000-0000-000000000001' and number = 1), null,
  'vista: la solicitud llega sin ver');
select lives_ok($q$select public.mark_order_seen(current_setting('t.o1')::uuid)$q$,
  'vista: el miembro la marca');
select is((select (seen_at is not null)::text || '/' || (updated_at = '2026-01-01T00:00:00Z')::text
  from public.orders where store_id = '51000000-0000-0000-0000-000000000001' and number = 1),
  'true/true', 'vista: queda marcada y no cambia updated_at');
select pg_temp.reset_role();
update public.orders set seen_at = '2026-02-02T00:00:00Z' where store_id = '51000000-0000-0000-0000-000000000001' and number = 1;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($q$select public.mark_order_seen(current_setting('t.o1')::uuid)$q$,
  'vista: marcarla otra vez no falla');
select is((select seen_at from public.orders where store_id = '51000000-0000-0000-0000-000000000001' and number = 1),
  '2026-02-02T00:00:00Z'::timestamptz, 'vista: es idempotente (conserva la primera fecha)');

-- ------------------------------------------------------- set_order_customer
select is(pg_temp.err($q$select public.set_order_customer(current_setting('t.o1')::uuid, 'c2000000-0000-0000-0000-000000000009')$q$),
  'not_found customer', 'vincular: un cliente de otra tienda no sirve');
select is(pg_temp.err($q$select public.set_order_customer(gen_random_uuid(), 'c1000000-0000-0000-0000-000000000001')$q$),
  'not_found order', 'vincular: pedido inexistente');
select is(pg_temp.err($q$select public.set_order_customer(current_setting('t.o1')::uuid, gen_random_uuid())$q$),
  'not_found customer', 'vincular: cliente inexistente');
select lives_ok($q$select public.set_order_customer(current_setting('t.o1')::uuid, 'c1000000-0000-0000-0000-000000000001')$q$,
  'vincular: el miembro lo vincula');
select is(
  (select o.customer_id::text || '/' || (o.updated_at > '2026-01-01T00:00:00Z')::text || '/' ||
          (select count(*) from public.order_items i where i.order_id = o.id and i.pack is not null)
   from public.orders o where o.store_id = '51000000-0000-0000-0000-000000000001' and o.number = 1),
  'c1000000-0000-0000-0000-000000000001/true/2', 'vincular: queda vinculado, actualiza updated_at y conserva las presentaciones');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is(pg_temp.err(format($q$select public.set_order_customer(%L, 'c2000000-0000-0000-0000-000000000009')$q$,
  current_setting('t.o1')::uuid)),
  'not_found order', 'vincular: miembro de otra tienda recibe not_found');
select pg_temp.reset_role();
select pg_temp.act_anon();
select is(pg_temp.err($q$select public.set_order_customer(gen_random_uuid(), gen_random_uuid())$q$),
  'permission denied for function set_order_customer', 'vincular: anónimo no ejecuta la función');
select pg_temp.reset_role();

-- ------------------------------------- Cotizar una solicitud (canal catálogo)
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($q$select public.update_order(current_setting('t.o1')::uuid,
  '{"channel":"catalogo","status":"quoted","customerId":"c1000000-0000-0000-0000-000000000001",
    "items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":3}]}'::jsonb)$q$,
  'cotizar: update_order acepta el canal catálogo');
select pg_temp.reset_role();
select is(
  (select row(status, channel, contact_name, contact_phone, (seen_at is not null))::text
   from public.orders where store_id = '51000000-0000-0000-0000-000000000001' and number = 1),
  '(quoted,catalogo,"Ana Visitante",+50577001133,t)', 'cotizar: conserva canal, contacto y vista');
select is(
  (select jsonb_agg(jsonb_build_object('qty', qty, 'price', unit_price, 'pack', pack)) from public.order_items i
   join public.orders o on o.id = i.order_id where o.store_id = '51000000-0000-0000-0000-000000000001' and o.number = 1),
  '[{"qty":3,"price":8000,"pack":null}]'::jsonb, 'cotizar: las prendas se reemplazan (mayorista ≥ 3) y la presentación se pierde');

-- ---------------------------------------------------- Link: palabras reservadas
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is(pg_temp.err($q$update public.settings set slug = 'pedidos' where store_id = '51000000-0000-0000-0000-000000000001'$q$),
  'new row for relation "settings" violates check constraint "settings_slug_not_reserved"',
  'link: una palabra reservada no se puede usar');
select is(pg_temp.err($q$update public.settings set slug = 'Mi Tienda' where store_id = '51000000-0000-0000-0000-000000000001'$q$),
  'new row for relation "settings" violates check constraint "settings_slug_check"',
  'link: formato inválido');
select is(pg_temp.err($q$update public.settings set slug = 'otra-tienda' where store_id = '51000000-0000-0000-0000-000000000001'$q$),
  'duplicate key value violates unique constraint "settings_slug_key"',
  'link: no se puede repetir el de otra tienda');
select is(pg_temp.err($q$update public.settings set slug = 'casa-nueva' where store_id = '51000000-0000-0000-0000-000000000001'$q$), 'ok',
  'link: uno válido sí');
select pg_temp.reset_role();

select * from finish();
rollback;
